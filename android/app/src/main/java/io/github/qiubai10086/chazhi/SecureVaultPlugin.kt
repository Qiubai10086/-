package io.github.qiubai10086.chazhi

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal class AndroidVaultCrypto : VaultCrypto {
    private val alias = "chazhi.accounts.aes256.v1"
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setUserAuthenticationRequired(false).build())
        }.generateKey()
    }
    override fun seal(account: String, plaintext: ByteArray): VaultSealed {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key()); cipher.updateAAD(account.toByteArray(Charsets.UTF_8))
        return VaultSealed(cipher.iv, cipher.doFinal(plaintext))
    }
    override fun open(account: String, value: VaultSealed): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, value.iv))
        cipher.updateAAD(account.toByteArray(Charsets.UTF_8)); return cipher.doFinal(value.ciphertext)
    }
}

/** Account is an AAD index; credentials and all policy metadata are encrypted. */
internal class PrivateVaultBlobs(private val directory: File) : VaultBlobs {
    init { check(directory.isDirectory || directory.mkdirs()) }
    private fun path(account: String): File = File(directory, MessageDigest.getInstance("SHA-256")
        .digest(account.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) } + ".vault")
    override fun accounts(): List<String> = directory.listFiles()?.filter { it.name.endsWith(".vault") || it.name.endsWith(".vault.bak") }
        ?.map { File(directory, it.name.removeSuffix(".bak")) }?.distinctBy { it.name }?.map { file ->
        DataInputStream(AtomicFile(file).openRead()).use { input ->
            check(input.readInt() == 1); val account = input.readUTF(); check(path(account).name == file.name); account
        }
    } ?: emptyList()
    override fun read(account: String): VaultSealed? {
        val file = path(account)
        if (!file.exists() && !File(file.path + ".bak").exists()) return null
        return DataInputStream(AtomicFile(file).openRead()).use { input ->
            check(input.readInt() == 1 && input.readUTF() == account)
            val ivSize = input.readInt(); check(ivSize == 12); val iv = ByteArray(ivSize); input.readFully(iv)
            val size = input.readInt(); check(size in 16..16384); val encrypted = ByteArray(size); input.readFully(encrypted)
            check(input.read() == -1); VaultSealed(iv, encrypted)
        }
    }
    override fun write(account: String, value: VaultSealed) {
        val file = AtomicFile(path(account)); val stream = file.startWrite()
        try {
            val out = DataOutputStream(stream); out.writeInt(1); out.writeUTF(account)
            out.writeInt(value.iv.size); out.write(value.iv); out.writeInt(value.ciphertext.size); out.write(value.ciphertext); out.flush()
            file.finishWrite(stream)
        } catch (e: Exception) { file.failWrite(stream); throw e }
    }
    override fun forget(account: String) { AtomicFile(path(account)).delete() }
}

@CapacitorPlugin(name = "SecureVault")
class SecureVaultPlugin : Plugin() {
    private val executor = Executors.newSingleThreadExecutor()
    private val vault get() = AndroidAccounts.vault(context)
    private fun metadata(r: VaultRecord): JSObject = JSObject().put("account", r.account).put("savedAt", r.savedAt)
        .put("lastManualLogin", r.lastManualLogin).put("invalid", r.invalid).put("invalidReason", r.invalidReason)
        .put("autoLoginEnabled", r.autoLoginEnabled).put("preferred", r.preferred).put("name", r.name)
    private fun perform(call: PluginCall, action: () -> JSObject) {
        executor.execute {
            try { call.resolve(synchronized(AndroidAccounts.lock) { action() }) }
            catch (e: VaultFailure) { call.reject("请重新输入密码", e.reason) }
            catch (_: Exception) { call.reject("无法读取本机加密账号，请重新输入密码", "VAULT_UNAVAILABLE") }
        }
    }
    @PluginMethod fun save(call: PluginCall) = perform(call) {
        val r = vault.save(requireNotNull(call.getString("account")), call.getString("vpnPassword"), call.getString("jwPassword"),
            call.getBoolean("manualLogin", false) == true, call.getString("invalidReason"), call.getBoolean("autoLoginEnabled"),
            call.getBoolean("preferred"), call.getString("name"))
        if(r.eligible(System.currentTimeMillis()))AndroidSchoolSessions.pool(context).persist(r.account) else if(r.invalid)AndroidSchoolSessions.pool(context).discard(r.account) else AndroidSchoolSessions.pool(context).forgetSaved(r.account)
        BackgroundJobs(context).reconcile(r.account);if(r.invalid)ReminderCenter.deactivate(context,r.account);metadata(r)
    }
    @PluginMethod fun load(call: PluginCall) = perform(call) {
        val r = vault.load(requireNotNull(call.getString("account")), call.getBoolean("automatic", true) == true)
        metadata(r).put("vpnPassword", r.vpnPassword).put("jwPassword", r.jwPassword)
    }
    @PluginMethod fun list(call: PluginCall) = perform(call) { JSObject().put("accounts", JSArray(vault.list().map { metadata(it) })) }
    @PluginMethod fun forget(call: PluginCall) = perform(call) { val account=requireNotNull(call.getString("account"));BackgroundJobs(context).cancel(account);ReminderCenter.deactivate(context,account,true);AndroidSchoolSessions.pool(context).discard(account);vault.forget(account);JSObject().put("ok", true) }
    @PluginMethod fun clear(call: PluginCall) = perform(call) { vault.list().forEach {BackgroundJobs(context).cancel(it.account);ReminderCenter.deactivate(context,it.account,true);AndroidSchoolSessions.pool(context).discard(it.account)};vault.clear();JSObject().put("ok", true) }
    override fun handleOnDestroy() { executor.shutdown(); super.handleOnDestroy() }
}

package io.github.qiubai10086.chazhi

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream

internal data class VaultSealed(val iv: ByteArray, val ciphertext: ByteArray)
internal interface VaultCrypto {
    fun seal(account: String, plaintext: ByteArray): VaultSealed
    fun open(account: String, value: VaultSealed): ByteArray
}
internal interface VaultBlobs {
    fun accounts(): List<String>
    fun read(account: String): VaultSealed?
    fun write(account: String, value: VaultSealed)
    fun forget(account: String)
}
internal class VaultFailure(val reason: String) : RuntimeException(reason)
internal data class VaultRecord(
    val account: String, val vpnPassword: String, val jwPassword: String,
    val savedAt: Long, val lastManualLogin: Long, val invalid: Boolean = false,
    val autoLoginEnabled: Boolean = true, val preferred: Boolean = false,
    val invalidReason: String = "", val name: String = ""
) {
    fun eligible(now: Long, automatic: Boolean = true): Boolean = !invalid && (!automatic || autoLoginEnabled) &&
        now >= lastManualLogin && now - lastManualLogin < SEVEN_DAYS
    companion object { const val SEVEN_DAYS = 7L * 24 * 60 * 60 * 1000 }
}

/** Shared tested record logic; only the Android implementation touches Keystore. */
internal class VaultStore(private val crypto: VaultCrypto, private val blobs: VaultBlobs, private val now: () -> Long = System::currentTimeMillis) {
    private fun raw(account: String): VaultRecord? {
        val sealed = blobs.read(account) ?: return null
        val bytes = crypto.open(account, sealed)
        try {
            return DataInputStream(ByteArrayInputStream(bytes)).use { input ->
                check(input.readInt() == 1)
                val record = VaultRecord(input.readUTF(), input.readUTF(), input.readUTF(), input.readLong(), input.readLong(),
                    input.readBoolean(), input.readBoolean(), input.readBoolean(), input.readUTF(), input.readUTF())
                check(record.account == account && input.available() == 0)
                record
            }
        } finally { bytes.fill(0) }
    }
    fun load(account: String, automatic: Boolean = true): VaultRecord {
        val record = raw(account) ?: throw VaultFailure("NOT_FOUND")
        if (!record.eligible(now(), automatic)) throw VaultFailure(if (record.invalidReason == "CAPTCHA_REQUIRED") "CAPTCHA_REQUIRED" else "REENTER_PASSWORD")
        return record
    }
    fun list(): List<VaultRecord> = blobs.accounts().sorted().mapNotNull { raw(it) }
    fun save(account: String, vpnPassword: String? = null, jwPassword: String? = null, manualLogin: Boolean = false,
             invalidReason: String? = null, autoLoginEnabled: Boolean? = null, preferred: Boolean? = null, name: String? = null): VaultRecord {
        require(account.isNotBlank() && account.length <= 200)
        val previous = raw(account)
        if (previous == null && !manualLogin) throw VaultFailure("NOT_FOUND")
        if (manualLogin) require(!vpnPassword.isNullOrEmpty() && vpnPassword.length <= 200 && !jwPassword.isNullOrEmpty() && jwPassword.length <= 200)
        val tick = now()
        val record = if (manualLogin) VaultRecord(account, vpnPassword!!, jwPassword!!, tick, tick,
            preferred = preferred ?: previous?.preferred ?: false, name = name ?: previous?.name ?: "")
        else previous!!.copy(invalid = if (invalidReason == "PASSWORD_INVALID") true else previous.invalid,
            invalidReason = invalidReason ?: previous.invalidReason,
            autoLoginEnabled = autoLoginEnabled ?: previous.autoLoginEnabled,
            preferred = preferred ?: previous.preferred, name = name ?: previous.name)
        val output = ByteArrayOutputStream()
        DataOutputStream(output).use { out ->
            out.writeInt(1); out.writeUTF(record.account); out.writeUTF(record.vpnPassword); out.writeUTF(record.jwPassword)
            out.writeLong(record.savedAt); out.writeLong(record.lastManualLogin); out.writeBoolean(record.invalid)
            out.writeBoolean(record.autoLoginEnabled); out.writeBoolean(record.preferred); out.writeUTF(record.invalidReason); out.writeUTF(record.name)
        }
        val bytes = output.toByteArray()
        try { blobs.write(account, crypto.seal(account, bytes)) } finally { bytes.fill(0); output.reset() }
        return record
    }
    fun forget(account: String) = blobs.forget(account)
    fun clear() { blobs.accounts().forEach { blobs.forget(it) } }
}

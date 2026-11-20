package io.github.qiubai10086.chazhi

import okhttp3.Cookie
import okhttp3.OkHttpClient
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Semaphore

/** Same Keystore cipher, separate purpose/AAD and files; Cookie values never cross the JS bridge. */
internal class SchoolCookieStore(private val crypto:VaultCrypto,private val blobs:VaultBlobs) {
    private fun key(account:String)="school-session|$account"
    fun read(account:String):List<Cookie> {
        val id=key(account);val sealed=blobs.read(id)?:return emptyList();val bytes=crypto.open(id,sealed)
        try { return DataInputStream(ByteArrayInputStream(bytes)).use { input ->
            check(input.readInt()==1);val count=input.readInt();check(count in 0..256)
            val out=List(count) {
                val name=input.readUTF();val value=input.readUTF();val domain=input.readUTF();val path=input.readUTF();val expiry=input.readLong()
                val hostOnly=input.readBoolean();val secure=input.readBoolean();val httpOnly=input.readBoolean();val persistent=input.readBoolean()
                check(domain in setOf("czjtu.edu.cn","vpn.czjtu.edu.cn","jw.vpn.czjtu.edu.cn"))
                Cookie.Builder().name(name).value(value).apply { if(hostOnly)hostOnlyDomain(domain)else domain(domain);path(path);if(secure)secure();if(httpOnly)httpOnly();if(persistent)expiresAt(expiry) }.build()
            }
            check(input.available()==0);out.filter { it.expiresAt>System.currentTimeMillis() }
        } } finally { bytes.fill(0) }
    }
    fun write(account:String,cookies:List<Cookie>) {
        val out=ByteArrayOutputStream();DataOutputStream(out).use { data ->
            data.writeInt(1);data.writeInt(cookies.size)
            for(c in cookies) {data.writeUTF(c.name);data.writeUTF(c.value);data.writeUTF(c.domain);data.writeUTF(c.path);data.writeLong(c.expiresAt);data.writeBoolean(c.hostOnly);data.writeBoolean(c.secure);data.writeBoolean(c.httpOnly);data.writeBoolean(c.persistent)}
        }
        val bytes=out.toByteArray();try {val sealed=crypto.seal(key(account),bytes);check(sealed.ciphertext.size<=16384);blobs.write(key(account),sealed)}finally {bytes.fill(0);out.reset()}
    }
    fun forget(account:String)=blobs.forget(key(account))
}

/** Shared by foreground and WorkManager; login is serialized per account, queries retain four slots. */
internal class SchoolSessionPool(private val saved:SchoolCookieStore,private val eligible:(String)->Boolean) {
    private data class State(val jar:MemorySchoolCookies,val client:OkHttpClient,var persistAllowed:Boolean=false)
    private val lock=Any();private val states=mutableMapOf<String,State>()
    private val gates=ConcurrentHashMap<String,Semaphore>();private val leases=ConcurrentHashMap<String,Pair<String,Semaphore>>()
    private fun state(account:String,restore:Boolean=false):State = states.getOrPut(account) {
        lateinit var value:State
        val jar=MemorySchoolCookies { persist(account,value) };value=State(jar,SchoolTransport.buildClient(jar))
        if(restore)try { jar.restore(saved.read(account)) }catch(_:Exception) { saved.forget(account) }
        value
    }
    fun client(account:String):OkHttpClient=synchronized(lock) {state(account).client}
    fun begin(id:String,account:String,restore:Boolean):Boolean {
        require(id.matches(Regex("[A-Za-z0-9-]{1,80}"))&&account.isNotBlank()&&account.length<=200&&!leases.containsKey(id))
        val gate=gates.getOrPut(account){Semaphore(1,true)};gate.acquire()
        try {
            check(leases.putIfAbsent(id,account to gate)==null)
            val mayPersist=eligible(account);val allow=restore&&mayPersist
            return synchronized(lock) {
                if(!allow)discardLocked(account)
                state(account,allow).apply{persistAllowed=mayPersist}.jar.snapshot().isNotEmpty()
            }
        }catch(e:Exception) {leases.remove(id);gate.release();throw e}
    }
    fun finish(id:String) {leases.remove(id)?.second?.release()}
    fun discard(account:String)=synchronized(lock) {discardLocked(account)}
    fun forgetSaved(account:String)=synchronized(lock){states[account]?.persistAllowed=false;saved.forget(account)}
    private fun discardLocked(account:String) {
        saved.forget(account);states.remove(account)?.let { it.client.dispatcher.cancelAll();it.jar.clear();it.client.connectionPool.evictAll() }
    }
    fun persist(account:String) {val allowed=eligible(account);synchronized(lock){val value=states[account]?:return;value.persistAllowed=allowed;if(allowed)saved.write(account,value.jar.snapshot())else saved.forget(account)}}
    private fun persist(account:String,value:State) {
        if(!eligible(account))return
        synchronized(lock) {if(states[account]===value&&value.persistAllowed)saved.write(account,value.jar.snapshot())}
    }
}

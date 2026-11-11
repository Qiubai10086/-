package io.github.qiubai10086.chazhi
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.*
import org.junit.Test
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
class SchoolSessionPoolTest {
 private class FakeCrypto:VaultCrypto {
  override fun seal(account:String,plaintext:ByteArray)=VaultSealed(account.toByteArray(),plaintext.map{(it.toInt() xor 77).toByte()}.toByteArray())
  override fun open(account:String,value:VaultSealed):ByteArray {check(value.iv.contentEquals(account.toByteArray()));return value.ciphertext.map{(it.toInt() xor 77).toByte()}.toByteArray()}
 }
 private class Blobs:VaultBlobs {val rows=mutableMapOf<String,VaultSealed>();override fun accounts()=rows.keys.toList();override fun read(account:String)=rows[account];override fun write(account:String,value:VaultSealed){rows[account]=value};override fun forget(account:String){rows.remove(account)}}
 private val url="https://jw.vpn.czjtu.edu.cn/".toHttpUrl()
 private fun cookie(value:String="synthetic-only")=Cookie.parse(url,"sid=$value; Path=/; Secure; HttpOnly")!!
 @Test fun encryptedCookieStorePreservesScopeAndFlagsAcrossReconstruction() {
  val b=Blobs();val s=SchoolCookieStore(FakeCrypto(),b);s.write("a",listOf(cookie()));assertFalse(String(b.rows.values.single().ciphertext).contains("synthetic-only"));val c=SchoolCookieStore(FakeCrypto(),b).read("a").single();assertEquals("synthetic-only",c.value);assertTrue(c.hostOnly);assertTrue(c.secure);assertTrue(c.httpOnly);assertFalse(c.persistent);assertTrue(c.matches(url))
 }
 @Test fun ciphertextCannotMoveAcrossAccountsOrCredentialPurpose() {
  val b=Blobs();val s=SchoolCookieStore(FakeCrypto(),b);s.write("a",listOf(cookie()));b.rows["school-session|b"]=b.rows.getValue("school-session|a");try{s.read("b");fail("wrong AAD accepted")}catch(_:IllegalStateException){};assertNull(b.rows["a"])
 }
 @Test fun sharedClientsSurviveClosingOneForegroundBindingAndRestoreAfterRestart() {
  val b=Blobs();val store=SchoolCookieStore(FakeCrypto(),b);val p=SchoolSessionPool(store){true};assertFalse(p.begin("first","a",true));val t1=SchoolTransport(p::client);val t2=SchoolTransport(p::client);t1.bind("first","a");t2.bind("second","a");assertSame(t1.client("first"),t2.client("second"));t1.client("first").cookieJar.saveFromResponse(url,listOf(cookie()));p.finish("first");t1.clear("first");assertEquals(1,t2.client("second").cookieJar.loadForRequest(url).size);val restarted=SchoolSessionPool(store){true};assertTrue(restarted.begin("third","a",true));restarted.finish("third")
 }
 @Test fun missingAndCorruptedSavedDataFallBackToEmptySession() {
  val b=Blobs();val s=SchoolCookieStore(FakeCrypto(),b);val p=SchoolSessionPool(s){true};assertFalse(p.begin("first","a",true));p.client("a").cookieJar.saveFromResponse(url,listOf(cookie()));p.finish("first");b.rows["school-session|a"]=VaultSealed(byteArrayOf(1),byteArrayOf(2));val fresh=SchoolSessionPool(s){true};assertFalse(fresh.begin("second","a",true));assertTrue(b.rows.isEmpty());fresh.finish("second")
 }
 @Test fun savedSessionsAndAccountClientsRemainIsolated() {
  val s=SchoolCookieStore(FakeCrypto(),Blobs());val p=SchoolSessionPool(s){true};p.begin("first","a",true);p.client("a").cookieJar.saveFromResponse(url,listOf(cookie()));p.finish("first");assertFalse(p.begin("second","b",true));assertTrue(p.client("b").cookieJar.loadForRequest(url).isEmpty());assertNotSame(p.client("a"),p.client("b"));p.finish("second")
 }
 @Test fun logoutDiscardsDiskMemoryAndLateCookieUpdates() {
  val b=Blobs();val p=SchoolSessionPool(SchoolCookieStore(FakeCrypto(),b)){true};p.begin("first","a",true);val old=p.client("a").cookieJar;old.saveFromResponse(url,listOf(cookie()));p.finish("first");p.discard("a");old.saveFromResponse(url,listOf(cookie("late")));assertTrue(b.rows.isEmpty());assertTrue(p.client("a").cookieJar.loadForRequest(url).isEmpty())
 }
 @Test fun expiredOrInvalidRememberedRecordCannotRestoreOrPersistCookies() {
  val b=Blobs();var eligible=true;val p=SchoolSessionPool(SchoolCookieStore(FakeCrypto(),b)){eligible};p.begin("first","a",true);p.client("a").cookieJar.saveFromResponse(url,listOf(cookie()));p.finish("first");eligible=false;assertFalse(p.begin("second","a",true));p.client("a").cookieJar.saveFromResponse(url,listOf(cookie()));assertTrue(b.rows.isEmpty());p.finish("second")
 }
 @Test fun foregroundAndBackgroundAuthenticationAreSerializedPerAccount() {
  val p=SchoolSessionPool(SchoolCookieStore(FakeCrypto(),Blobs())){true};p.begin("foreground","a",true);val executor=Executors.newSingleThreadExecutor();try{val bg=executor.submit<Boolean>{p.begin("background","a",true)};try{bg.get(100,TimeUnit.MILLISECONDS);fail("overlapping login accepted")}catch(_:TimeoutException){};p.finish("foreground");assertFalse(bg.get(2,TimeUnit.SECONDS));p.finish("background")}finally{executor.shutdownNow()}
 }
 @Test fun disablingRememberClearsOnlyDiskAndStopsLatePersistenceButKeepsManualLoginUsable() {
  val b=Blobs();var allowed=true;val p=SchoolSessionPool(SchoolCookieStore(FakeCrypto(),b)){allowed};p.begin("manual","a",false);val jar=p.client("a").cookieJar;jar.saveFromResponse(url,listOf(cookie()));p.finish("manual");assertFalse(b.rows.isEmpty());allowed=false;p.forgetSaved("a");assertEquals(1,jar.loadForRequest(url).size);jar.saveFromResponse(url,listOf(cookie("late")));assertTrue(b.rows.isEmpty());assertEquals("late",p.client("a").cookieJar.loadForRequest(url).single().value);allowed=true;p.persist("a");assertFalse(b.rows.isEmpty())
 }
}

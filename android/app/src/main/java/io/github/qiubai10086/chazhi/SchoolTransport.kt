package io.github.qiubai10086.chazhi

import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import okhttp3.Request
import okhttp3.Response

/** No disk cache, WebView cookie manager, persistent jar or automatic redirect. */
internal class MemorySchoolCookies(private val changed: () -> Unit = {}) : CookieJar {
    private val cookies = mutableListOf<Cookie>()
    private var closed = false
    override fun saveFromResponse(url: HttpUrl, incoming: List<Cookie>) {
        if(incoming.isEmpty())return
        synchronized(this) {
            if (closed) return
            for (cookie in incoming) {
                cookies.removeAll { it.name == cookie.name && it.domain == cookie.domain && it.path == cookie.path }
                if (cookie.expiresAt > System.currentTimeMillis()) cookies.add(cookie)
            }
        }
        changed() // Never acquire the encrypted-store lock while holding the jar lock.
    }
    @Synchronized override fun loadForRequest(url: HttpUrl): List<Cookie> {
        cookies.removeAll { it.expiresAt <= System.currentTimeMillis() }
        return cookies.filter { it.matches(url) }
    }
    @Synchronized fun clear() { closed = true; cookies.clear() }
    @Synchronized fun snapshot(): List<Cookie> = cookies.filter { it.expiresAt>System.currentTimeMillis() }
    @Synchronized fun restore(values: List<Cookie>) { check(!closed);cookies.clear();cookies.addAll(values.filter { it.expiresAt>System.currentTimeMillis() }) }
}

internal class SchoolTransport(private val sharedClient: ((String)->OkHttpClient)? = null) {
    companion object {
        private val upstreamSlots=SchoolRequestQueue()
        internal fun <T> bounded(action: () -> T): T = upstreamSlots.run(action=action)
        internal fun requestContext(view:String,pending:Boolean) {upstreamSlots.configure(view,pending)}
        internal fun buildClient(jar: MemorySchoolCookies): OkHttpClient = OkHttpClient.Builder().cookieJar(jar)
            .eventListenerFactory { call -> call.request().tag(RequestTiming::class.java) ?: okhttp3.EventListener.NONE }
            .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
            .connectTimeout(6, TimeUnit.SECONDS).readTimeout(18, TimeUnit.SECONDS)
            .callTimeout(24, TimeUnit.SECONDS).build()
    }
    private data class Account(val jar: MemorySchoolCookies, val client: OkHttpClient)
    private val accounts = ConcurrentHashMap<String, Account>()
    private val closed = ConcurrentHashMap.newKeySet<String>()
    private val bindings = ConcurrentHashMap<String,String>()
    private val calls = ConcurrentHashMap<String,MutableSet<okhttp3.Call>>()
    @Synchronized fun bind(id:String,account:String) {
        require(id.matches(Regex("[A-Za-z0-9-]{1,80}"))&&!closed.contains(id)&&sharedClient!=null&&!accounts.containsKey(id))
        bindings[id]=account
    }
    fun account(id:String):String?=bindings[id]
    fun allowed(url: HttpUrl): Boolean = url.isHttps && url.port == 443 && url.username.isEmpty() && url.password.isEmpty() &&
        url.host in setOf("vpn.czjtu.edu.cn", "jw.vpn.czjtu.edu.cn")
    @Synchronized fun client(id: String): OkHttpClient {
        require(id.matches(Regex("[A-Za-z0-9-]{1,80}")) && !closed.contains(id))
        bindings[id]?.let { return requireNotNull(sharedClient)(it) }
        return accounts.getOrPut(id) {
            val jar = MemorySchoolCookies()
            Account(jar, buildClient(jar))
        }.client
    }
    @Synchronized fun clear(id: String) {
        closed.add(id)
        bindings.remove(id)
        calls.remove(id)?.forEach { it.cancel() }
        accounts.remove(id)?.let { it.client.dispatcher.cancelAll(); it.jar.clear(); it.client.connectionPool.evictAll() }
    }
    @Synchronized fun clearAll() { (accounts.keys+bindings.keys).toSet().forEach { clear(it) } }
    fun <T> exchange(id: String, request: Request, read: (Response) -> T): T = upstreamSlots.run(request.tag(SchoolRequestKind::class.java)?.value?:"background") {
        val call=client(id).newCall(request);val owned=calls.getOrPut(id) { ConcurrentHashMap.newKeySet() };owned.add(call)
        try { if(closed.contains(id))call.cancel();call.execute().use(read) } finally { owned.remove(call) }
    }
}

package io.github.qiubai10086.chazhi

import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.Semaphore
import okhttp3.Request
import okhttp3.Response

/** No disk cache, WebView cookie manager, persistent jar or automatic redirect. */
internal class MemorySchoolCookies : CookieJar {
    private val cookies = mutableListOf<Cookie>()
    private var closed = false
    @Synchronized override fun saveFromResponse(url: HttpUrl, incoming: List<Cookie>) {
        if (closed) return
        for (cookie in incoming) {
            cookies.removeAll { it.name == cookie.name && it.domain == cookie.domain && it.path == cookie.path }
            if (cookie.expiresAt > System.currentTimeMillis()) cookies.add(cookie)
        }
    }
    @Synchronized override fun loadForRequest(url: HttpUrl): List<Cookie> {
        cookies.removeAll { it.expiresAt <= System.currentTimeMillis() }
        return cookies.filter { it.matches(url) }
    }
    @Synchronized fun clear() { closed = true; cookies.clear() }
}

internal class SchoolTransport {
    companion object {
        private val upstreamSlots=Semaphore(4,true)
        internal fun <T> bounded(action: () -> T): T {
            upstreamSlots.acquire()
            try { return action() } finally { upstreamSlots.release() }
        }
    }
    private data class Account(val jar: MemorySchoolCookies, val client: OkHttpClient)
    private val accounts = ConcurrentHashMap<String, Account>()
    private val closed = ConcurrentHashMap.newKeySet<String>()
    fun allowed(url: HttpUrl): Boolean = url.isHttps && url.port == 443 && url.username.isEmpty() && url.password.isEmpty() &&
        url.host in setOf("vpn.czjtu.edu.cn", "jw.vpn.czjtu.edu.cn")
    @Synchronized fun client(id: String): OkHttpClient {
        require(id.matches(Regex("[A-Za-z0-9-]{1,80}")) && !closed.contains(id))
        return accounts.getOrPut(id) {
            val jar = MemorySchoolCookies()
            Account(jar, OkHttpClient.Builder().cookieJar(jar)
                .eventListenerFactory { call -> call.request().tag(RequestTiming::class.java) ?: okhttp3.EventListener.NONE }
                .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
                .connectTimeout(6, TimeUnit.SECONDS).readTimeout(18, TimeUnit.SECONDS)
                .callTimeout(24, TimeUnit.SECONDS).build())
        }.client
    }
    @Synchronized fun clear(id: String) {
        closed.add(id)
        accounts.remove(id)?.let { it.client.dispatcher.cancelAll(); it.jar.clear(); it.client.connectionPool.evictAll() }
    }
    @Synchronized fun clearAll() { accounts.keys.toList().forEach { clear(it) } }
    fun <T> exchange(id: String, request: Request, read: (Response) -> T): T = bounded { client(id).newCall(request).execute().use(read) }
}

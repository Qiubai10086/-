package io.github.qiubai10086.chazhi

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.InterruptedIOException
import java.util.concurrent.Executors

@CapacitorPlugin(name = "SchoolHttp")
class SchoolHttpPlugin : Plugin() {
    private val transport = SchoolTransport()
    private val executor = Executors.newFixedThreadPool(4)
    @PluginMethod fun request(call: PluginCall) {
        val id = call.getString("accountId") ?: return call.reject("缺少内存账号标识", "INVALID_REQUEST")
        val url = try { (call.getString("url") ?: "").toHttpUrl() } catch (_: Exception) { return call.reject("地址无效", "BLOCKED_URL") }
        if (!transport.allowed(url)) return call.reject("学校请求地址不在白名单内", "BLOCKED_URL")
        val method = call.getString("method") ?: "GET"
        if (method !in setOf("GET", "POST")) return call.reject("请求方法无效", "INVALID_REQUEST")
        executor.execute {
            try {
                val builder = Request.Builder().url(url).header("User-Agent", "Chazhi/0.1 Android (personal use)")
                val headers = call.getObject("headers") ?: JSObject()
                for (key in headers.keys()) {
                    // The in-memory jar exclusively owns cookies; JS cannot inject them.
                    require(key.lowercase() in setOf("content-type", "referer", "origin", "x-requested-with", "accept"))
                    builder.header(key, requireNotNull(headers.getString(key)))
                }
                if (method == "POST") builder.post((call.getString("body") ?: "").toRequestBody("application/x-www-form-urlencoded".toMediaType()))
                transport.client(id).newCall(builder.build()).execute().use { response ->
                    val exposed = JSObject()
                    // Never return Set-Cookie, cookie jars or authentication headers to JS.
                    for (name in listOf("Content-Type", "Location")) response.header(name)?.let { exposed.put(name, it) }
                    call.resolve(JSObject().put("status", response.code).put("headers", exposed).put("body", response.body?.string() ?: ""))
                }
            } catch (_: InterruptedIOException) { call.reject("学校连接超时", "UPSTREAM_TIMEOUT")
            } catch (_: Exception) { call.reject("学校连接未能完成", "UPSTREAM_NETWORK") }
        }
    }
    @PluginMethod fun clearAccount(call: PluginCall) {
        call.getString("accountId")?.let { transport.clear(it) }
        call.resolve()
    }
    @PluginMethod fun clearAll(call: PluginCall) { transport.clearAll(); call.resolve() }
    override fun handleOnDestroy() { transport.clearAll(); executor.shutdownNow(); super.handleOnDestroy() }
}

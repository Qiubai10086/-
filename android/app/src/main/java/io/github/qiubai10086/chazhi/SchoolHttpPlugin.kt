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
import java.io.File

@CapacitorPlugin(name = "SchoolHttp")
class SchoolHttpPlugin : Plugin() {
    private val transport by lazy { SchoolTransport { account -> AndroidSchoolSessions.pool(context.applicationContext).client(account) } }
    private val executor = Executors.newFixedThreadPool(4)
    private val leases=java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
    @PluginMethod fun beginSession(call:PluginCall) {executor.execute {
        val id=call.getString("accountId")?:return@execute call.reject("缺少会话标识","INVALID_REQUEST")
        try {
            val account=requireNotNull(call.getString("account"));require(account.isNotBlank()&&account.length<=200)
            val restored=AndroidSchoolSessions.pool(context).begin(id,account,call.getBoolean("restore",true)==true)
            leases.add(id);transport.bind(id,account)
            call.resolve(JSObject().put("restored",restored))
        }catch(_:Exception){AndroidSchoolSessions.pool(context).finish(id);leases.remove(id);call.reject("无法恢复学校会话","SESSION_UNAVAILABLE")}
    } }
    @PluginMethod fun endSession(call:PluginCall) {call.getString("accountId")?.let {id->if(leases.remove(id))AndroidSchoolSessions.pool(context).finish(id)};call.resolve()}
    @PluginMethod fun discardSession(call:PluginCall) {
        try {transport.account(requireNotNull(call.getString("accountId")))?.let {AndroidSchoolSessions.pool(context).discard(it)};call.resolve()}
        catch(_:Exception){call.reject("无法清除学校会话","SESSION_UNAVAILABLE")}
    }
    @PluginMethod fun forgetSession(call:PluginCall) {
        try {AndroidSchoolSessions.pool(context).discard(requireNotNull(call.getString("account")));call.resolve()}
        catch(_:Exception){call.reject("无法清除学校会话","SESSION_UNAVAILABLE")}
    }
    @PluginMethod fun setRequestContext(call:PluginCall) {
        val view=call.getString("view")
        if(view !in SchoolRequestQueue.views)return call.reject("页面参数无效","INVALID_REQUEST")
        SchoolTransport.requestContext(requireNotNull(view),call.getBoolean("primaryPending",false)==true)
        call.resolve()
    }
    @PluginMethod fun request(call: PluginCall) {
        val timing = RequestTiming()
        fun measured(): JSObject = JSObject().also { result -> timing.values().forEach { (key,value) -> result.put(key,value?:org.json.JSONObject.NULL) } }
        val id = call.getString("accountId") ?: return call.reject("缺少内存账号标识", "INVALID_REQUEST")
        val url = try { (call.getString("url") ?: "").toHttpUrl() } catch (_: Exception) { return call.reject("地址无效", "BLOCKED_URL") }
        if (!transport.allowed(url)) return call.reject("学校请求地址不在白名单内", "BLOCKED_URL")
        val method = call.getString("method") ?: "GET"
        if (method !in setOf("GET", "POST")) return call.reject("请求方法无效", "INVALID_REQUEST")
        val kind=call.getString("requestKind")?:"auth"
        if(kind !in SchoolRequestQueue.kinds)return call.reject("查询类型无效","INVALID_REQUEST")
        executor.execute {
            try {
                val builder = Request.Builder().url(url).tag(RequestTiming::class.java,timing).tag(SchoolRequestKind::class.java,SchoolRequestKind(kind)).header("User-Agent", "Chazhi/0.1 Android (personal use)")
                val headers = call.getObject("headers") ?: JSObject()
                for (key in headers.keys()) {
                    // The in-memory jar exclusively owns cookies; JS cannot inject them.
                    require(key.lowercase() in setOf("content-type", "referer", "origin", "x-requested-with", "accept"))
                    builder.header(key, requireNotNull(headers.getString(key)))
                }
                if (method == "POST") builder.post((call.getString("body") ?: "").toRequestBody("application/x-www-form-urlencoded".toMediaType()))
                transport.exchange(id,builder.build()) { response ->
                    val exposed = JSObject()
                    // Never return Set-Cookie, cookie jars or authentication headers to JS.
                    for (name in listOf("Content-Type", "Location")) response.header(name)?.let { exposed.put(name, it) }
                    val body=response.body?.string() ?: ""
                    call.resolve(JSObject().put("status", response.code).put("headers", exposed).put("body", body).put("timing",measured()))
                }
            } catch (_: InterruptedIOException) { call.reject("学校连接超时", "UPSTREAM_TIMEOUT",JSObject().put("timing",measured()))
            } catch (_: Exception) { call.reject("学校连接未能完成", "UPSTREAM_NETWORK",JSObject().put("timing",measured())) }
        }
    }
    @PluginMethod fun clearAccount(call: PluginCall) {
        call.getString("accountId")?.let {id->if(leases.remove(id))AndroidSchoolSessions.pool(context).finish(id);transport.clear(id)}
        call.resolve()
    }
    @PluginMethod fun clearAll(call: PluginCall) { leases.toList().forEach {if(leases.remove(it))AndroidSchoolSessions.pool(context).finish(it)};transport.clearAll();call.resolve() }
    @PluginMethod fun exportTiming(call: PluginCall) {
        try {
            val report=sanitizedTimings(call.getObject("report")?:JSObject())
            // This one intentionally exportable file contains only allowlisted statistics.
            File(requireNotNull(context.getExternalFilesDir(null)),"diagnostics-s0.json").writeText(report.toString())
            call.resolve(JSObject().put("saved",true))
        } catch(_:Exception) { call.reject("无法保存脱敏耗时统计","DIAGNOSTICS_UNAVAILABLE") }
    }
    override fun handleOnDestroy() { leases.toList().forEach {if(leases.remove(it))AndroidSchoolSessions.pool(context).finish(it)};transport.clearAll();executor.shutdownNow();super.handleOnDestroy() }
}

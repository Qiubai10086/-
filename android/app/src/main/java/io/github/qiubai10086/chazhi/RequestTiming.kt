package io.github.qiubai10086.chazhi

import okhttp3.Call
import okhttp3.Connection
import okhttp3.EventListener
import org.json.JSONArray
import org.json.JSONObject

internal fun sanitizedTimings(raw: JSONObject): JSONObject {
    val names=setOf("VPN登录","VPN跳转","教务登录页","教务公钥","教务跳转","空教室/查询条件","课表首页","主课表","实验课","开放实验课","考试","未排考试","学校其他跳转")
    val stages=setOf("登录","登录/VPN","登录/教务","登录/查询条件","登录/会话验证","课表","考试","空教室")
    fun rows(key:String,limit:Int,fields:List<String>,label:(String)->String): JSONArray {
        val input=raw.optJSONArray(key)?:JSONArray();val output=JSONArray()
        for(i in 0 until minOf(limit,input.length())) {
            val row=input.optJSONObject(i)?:continue;val result=JSONObject()
            for(field in fields) {
                val value=row.opt(field)
                if(value is Number&&value.toDouble().isFinite()&&value.toDouble()>=0)result.put(field,value)
            }
            if(key!="rounds")result.put("name",label(row.optString("name")))
            if(row.optBoolean("failed"))result.put("failed",true)
            output.put(result)
        }
        return output
    }
    val result=JSONObject().put("schema",1).put("unit","ms").put("failed",raw.optBoolean("failed"))
        .put("firstByte","响应头接收完成的近似值；含响应头接收时间")
        .put("requests",rows("requests",400,listOf("id","round","queueMs","connectionMs","waitHeadersMs","downloadMs","parseMs","totalMs","sentAtMs","headersAtMs")) { value ->
            val method=value.substringBefore(' ');val name=value.substringAfter(' ',"")
            if(method in setOf("GET","POST")&&name in names)value else "学校其他请求"
        })
        .put("stages",rows("stages",120,listOf("round","totalMs")) { if(it in stages)it else "其他阶段" })
        .put("rounds",rows("rounds",3,listOf("round","loginMs","timetableMs","examsMs","classroomsMs","allMs")) { "" })
    if(raw.has("keyTrialPassed")) {
        result.put("keyTrialPassed",raw.optBoolean("keyTrialPassed"));val trials=JSONArray();val input=raw.optJSONArray("keyTrials")?:JSONArray()
        for(i in 0 until minOf(3,input.length())){val row=input.optJSONObject(i)?:continue;trials.put(JSONObject().put("round",row.optInt("round")).put("passed",row.optBoolean("passed")))}
        result.put("keyTrials",trials)
    }
    return result
}

/** Monotonic durations only. No URL, headers, credentials or payload retained. */
internal class RequestTiming(private val queuedAt: Long = System.nanoTime()) : EventListener() {
    private var started = 0L
    private var connected = 0L
    private var sent = 0L
    private var headers = 0L
    private var body = 0L
    override fun callStart(call: Call) { started = System.nanoTime() }
    override fun connectionAcquired(call: Call, connection: Connection) { connected = System.nanoTime() }
    override fun requestHeadersEnd(call: Call, request: okhttp3.Request) { sent = System.nanoTime() }
    override fun requestBodyEnd(call: Call, byteCount: Long) { sent = System.nanoTime() }
    override fun responseHeadersStart(call: Call) { headers = System.nanoTime() }
    override fun responseBodyEnd(call: Call, byteCount: Long) { body = System.nanoTime() }
    fun values(): Map<String, Double?> {
        val end = System.nanoTime()
        fun ms(a: Long, b: Long): Double? = if(a > 0 && b >= a) (b-a)/1e6 else null
        return mapOf("queueMs" to ms(queuedAt,started), "connectionMs" to ms(started,connected),
            "waitHeadersMs" to ms(sent,headers), "downloadMs" to ms(headers,if(body>0)body else end),
            "sentAtMs" to if(sent>0)sent/1e6 else null,"headersAtMs" to if(headers>0)headers/1e6 else null,
            "nativeMs" to ms(queuedAt,end))
    }
}

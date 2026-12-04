package io.github.qiubai10086.chazhi

import okhttp3.FormBody
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import org.jsoup.Jsoup
import org.jsoup.nodes.Document
import org.jsoup.nodes.Element
import java.math.BigInteger
import java.security.SecureRandom
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.Base64
import java.util.UUID

internal const val SCHOOL = "https://jw.vpn.czjtu.edu.cn"
internal const val VPN = "https://vpn.czjtu.edu.cn"
internal const val ROOM_INDEX = "$SCHOOL/cdjy/cdjy_cxKxcdlb.html?gnmkdm=N2155&layout=default"
internal const val ROOM_QUERY = "$SCHOOL/cdjy/cdjy_cxKxcdlb.html?doType=query&gnmkdm=N2155"
internal const val EXAM_INDEX = "$SCHOOL/kwgl/kscx_cxXsksxxIndex.html?gnmkdm=N358105&layout=default"
internal const val EXAM_QUERY = "$SCHOOL/kwgl/kscx_cxXsksxxIndex.html?doType=query&gnmkdm=N358105"
internal const val GRADE_INDEX = "$SCHOOL/cjcx/cjcx_cxDgXscj.html?gnmkdm=N305005&layout=default"
internal const val GRADE_QUERY = "$SCHOOL/cjcx/cjcx_cxXsgrcj.html?doType=query&gnmkdm=N305005"
internal data class SchoolReply(val status: Int, val url: String, val body: String, val mime: String = "text/html", val location: String? = null)
internal class BackgroundSchoolFailure(val code: String, message: String, val reason: String? = null, val diagnostic: JSONObject? = null) : RuntimeException(message)
internal fun failure(message: String, code: String = "INVALID_RESPONSE"): Nothing = throw BackgroundSchoolFailure(code, message)
internal interface SchoolWire {
    fun request(method: String, url: String, fields: Map<String, String>?, headers: Map<String, String>): SchoolReply
    fun close() {}
}

/** Own RAM jar; identical whitelist, bounded manual redirects, no WebView cookies. */
internal class TransportSchoolWire(private val transport: SchoolTransport = SchoolTransport(),private val sessions:SchoolSessionPool?=null,private val account:String?=null) : SchoolWire {
    private val id = UUID.randomUUID().toString()
    init {if(account!=null)transport.bind(id,account)}
    fun beginSession():Boolean=if(account!=null&&sessions!=null)sessions.begin(id,account,true) else false
    fun finishSession(){sessions?.finish(id)}
    fun discardSession(){if(account!=null)sessions?.discard(account)}
    override fun request(method: String, url: String, fields: Map<String, String>?, headers: Map<String, String>): SchoolReply {
        var current = url.toHttpUrl(); var verb = method; var data = fields; val h = headers.toMutableMap()
        repeat(11) { hop ->
            if (!transport.allowed(current)) failure("学校请求地址不在白名单内", "BLOCKED_URL")
            val body = data?.let { FormBody.Builder().apply { it.forEach { (k,v) -> add(k,v) } }.build() }
            val req = Request.Builder().url(current).header("User-Agent","Chazhi/0.1 Android (personal use)").apply { h.forEach { (k,v) -> header(k,v) } }.method(verb, body).build()
            val reply=transport.exchange(id,req) { response ->
                val location = response.header("Location")
                if (response.code !in listOf(301,302,303,307,308)) return@exchange SchoolReply(response.code, current.toString(), response.body?.string() ?: "", response.header("Content-Type") ?: "")
                if (hop == 10 || location == null) failure("学校登录重定向异常", "UPSTREAM_HTTP")
                val next = current.resolve(location) ?: failure("学校登录重定向异常", "UPSTREAM_HTTP")
                if (!transport.allowed(next)) failure("学校请求地址不在白名单内", "BLOCKED_URL")
                if (next.host != current.host) { h.remove("Authorization"); h.remove("authorization"); h.remove("Origin") }
                if (response.code == 303 || verb == "POST" && response.code in listOf(301,302)) { verb = "GET"; data = null }
                current = next
                null
            }
            if(reply!=null)return reply
        }
        failure("学校登录重定向异常", "UPSTREAM_HTTP")
    }
    override fun close() {finishSession();transport.clear(id)}
}

/** Minimal port: authentication/configuration, paginated classrooms, exams. No timetable. */
internal class BackgroundSchoolClient(private val wire: SchoolWire, private val now: () -> Long = System::currentTimeMillis,
    private val pause: () -> Unit = { Thread.sleep(200) }, private val stopped: () -> Boolean = { false },
    private val allowMissingEnd: Boolean = false) {
    private fun request(method: String, url: String, fields: Map<String,String>? = null, headers: Map<String,String> = emptyMap()): SchoolReply {
        if (stopped()) failure("查询已取消", "CANCELLED")
        return wire.request(method,url,fields,headers)
    }
    private fun doc(r: SchoolReply) = Jsoup.parse(r.body)
    private fun fields(form: Element): Map<String,String> = form.select("input[name]").associate { it.attr("name") to it.attr("value") }
    private fun login(d: Document) = d.select("input[name]").any { it.attr("name") in listOf("user[login]","yhm","mm") }
    private fun captcha(d: Element) = d.select("form input[name]").any { Regex("captcha|kaptcha|yzm|verify.?code",RegexOption.IGNORE_CASE).containsMatchIn(it.attr("name")) }
    private fun auth(message: String, reason: String? = null): Nothing = throw BackgroundSchoolFailure("AUTH_REQUIRED",message,reason)
    private fun ok(r: SchoolReply): SchoolReply { if (r.status !in 200..399) failure("学校连接失败或超时，请稍后重试","UPSTREAM_NETWORK"); return r }
    fun validateSession():JSONObject {
        val reply=request("GET",ROOM_INDEX)
        if(reply.status in listOf(401,403,901))auth("学校会话已失效")
        return configuration(reply)
    }
    fun configuration(r: SchoolReply): JSONObject {
        ok(r); val d = doc(r)
        if(captcha(d))auth("学校需要验证码，请先在官方页面完成验证","CAPTCHA_REQUIRED")
        fun token(pattern: String) = Regex(pattern).find(r.body)?.groupValues?.get(1)
        val week=token("var dqzc=.*?parseInt\\(\"(\\d+)\"\\)")
        val day=token("var dqxq=.*?parseInt\\(\"(\\d+)\"\\)")
        val today=token("ZXRQ=(\\d{4}-\\d{2}-\\d{2})"); val end=token("ZDRQ=(\\d{4}-\\d{2}-\\d{2})")
        if (week==null || day==null || today==null || (end==null&&!allowMissingEnd)) {
            val u=r.url.toHttpUrl()
            val diagnostic=JSONObject().put("status",r.status).put("host",u.host).put("path",u.encodedPath)
                .put("formIds",JSONArray(d.select("form").map { it.id() })).put("loginForm",d.select("form").any { val f=fields(it); f.containsKey("yhm")||f.containsKey("user[login]") })
                .put("queryForm",d.select("form#searchForm").isNotEmpty())
                .put("flags",JSONArray(listOf("验证码","其他地方","登录","权限","异常","失败","维护","会话","终端","连接","非法","禁止","超时","上限").filter { r.body.contains(it) }))
                .put("metadataTokens",JSONObject().apply { listOf("dqzc","dqxq","ZXRQ","ZDRQ").forEach { put(it,r.body.contains(it)) } })
            throw BackgroundSchoolFailure("AUTH_REQUIRED","学校登录状态需要重新确认，未能读取查询条件",diagnostic=diagnostic)
        }
        val f=d.selectFirst("form#searchForm")?.let { fields(it) }
        if (f==null || listOf("fwzt","xnm","xqm").any { !f.containsKey(it) }) auth("学校登录状态需要重新确认，未能读取查询条件")
        val defaults=JSONObject(); listOf("cdlb_id","cdejlb_id","qszws","jszws","cdmc","cd_id","cdjylx","sfbhkc").forEach { defaults.put(it,"") }
        listOf("fwzt","xnm","xqm").forEach { defaults.put(it,f[it]) }; defaults.put("xqh_id","1").put("jyfs","0")
        return JSONObject().put("connected",true).put("schoolDate",today).put("minDate",today).put("maxDate",end)
            .put("week",week.toInt()).put("weekday",day.toInt()).put("defaults",defaults)
            .put("buildings",JSONArray(d.select("select#lh option").map { JSONObject().put("value",it.attr("value")).put("text",it.wholeText()) }))
    }
    fun authenticate(account: String, vpnPassword: String, jwPassword: String, progress: (String) -> Unit = {}): JSONObject {
        progress("正在连接 VPN"); val vpnUrl="$VPN/users/sign_in"
        var r=ok(request("GET",vpnUrl)); var d=doc(r)
        var form=d.select("form").find { fields(it).containsKey("user[login]") } ?: auth("学校未返回 VPN 登录表单")
        if (captcha(d)) auth("学校需要验证码，请先在官方页面完成验证","CAPTCHA_REQUIRED")
        var action=r.url.toHttpUrl().resolve(form.attr("action")) ?: auth("VPN 登录地址异常")
        if (action.host!="vpn.czjtu.edu.cn") auth("VPN 登录地址异常")
        r=ok(request("POST",action.toString(),fields(form)+mapOf("user[login]" to account,"user[password]" to vpnPassword),mapOf("Origin" to VPN,"Referer" to vpnUrl)))
        d=doc(r); if (d.select("form").any { fields(it).containsKey("user[login]") }) auth("VPN 登录未成功，请核对 VPN 账号和密码；如需验证码，请先在学校页面处理",if(captcha(d))"CAPTCHA_REQUIRED" else "PASSWORD_INVALID")
        progress("VPN 已连接，正在连接教务系统")
        r=ok(request("GET","$SCHOOL/xtgl/login_slogin.html")); d=doc(r)
        if (r.url.toHttpUrl().host!="jw.vpn.czjtu.edu.cn") auth("VPN 会话不可用，请重新连接")
        form=d.select("form").find { val f=fields(it); f.containsKey("yhm")&&f.containsKey("mm") } ?: auth("学校未返回教务登录表单")
        if (fields(form).keys.any { it.lowercase() in listOf("yzm","captcha","kaptcha") }) auth("学校需要验证码，请先在官方页面完成验证","CAPTCHA_REQUIRED")
        val key=JSONObject(ok(request("GET","$SCHOOL/xtgl/login_getPublicKey.html?time=${now()}")).body)
        action=r.url.toHttpUrl().resolve(form.attr("action")) ?: auth("教务登录地址异常")
        if (action.host!="jw.vpn.czjtu.edu.cn") auth("教务登录地址异常")
        val cipher=encrypt(jwPassword,key.getString("modulus"),key.getString("exponent"))
        r=ok(request("POST",action.toString(),fields(form)+mapOf("yhm" to account,"mm" to cipher),mapOf("Origin" to SCHOOL,"Referer" to r.url)))
        d=doc(r); if (d.select("form").any { fields(it).containsKey("yhm") }) auth("教务登录未成功，请核对教务密码（与 VPN 密码不同）",if(captcha(d))"CAPTCHA_REQUIRED" else "PASSWORD_INVALID")
        progress("教务已连接，正在读取查询条件")
        return configuration(request("GET",ROOM_INDEX))
    }
    fun rooms(conditions: Map<String,String>, pageSize: Int = 15): JSONObject {
        val rooms=JSONArray(); val seen=mutableSetOf<String>(); var expected: Pair<Int,Int>?=null
        for (page in 1..100) {
            val r=request("POST",ROOM_QUERY,conditions+mapOf("_search" to "false","nd" to now().toString(),"queryModel.showCount" to pageSize.toString(),"queryModel.currentPage" to page.toString(),"queryModel.sortName" to "cdbh","queryModel.sortOrder" to "asc","time" to "1"),mapOf("Referer" to ROOM_INDEX,"X-Requested-With" to "XMLHttpRequest"))
            if (r.status in listOf(401,403,901)||r.url.contains("/users/sign_in")||r.url.contains("/login_")) failure("学校登录已失效，请点击“连接学校”重新连接","AUTH_EXPIRED")
            if (r.status!=200) failure("学校服务返回错误（${r.status}），请稍后重试","UPSTREAM_HTTP")
            if (!r.mime.lowercase().contains("json")) {
                if(captcha(doc(r)))failure("学校需要验证码，请先在官方页面完成验证","CAPTCHA_REQUIRED")
                failure("学校未返回查询数据，请重新连接学校后重试","AUTH_REQUIRED")
            }
            val data=try { JSONObject(r.body) } catch (_:Exception) { failure("School response schema changed") }
            val keys=listOf("currentPage","totalPage","totalResult")
            if (keys.any { data.isNull(it)||data.opt(it).toString().toDoubleOrNull()?.let { n -> n%1!=0.0 }!=false }) failure("School response schema changed")
            val current=data.getInt(keys[0]); val pages=data.getInt(keys[1]); val total=data.getInt(keys[2]); val rows=data.optJSONArray("items")
            if (rows==null||current!=page||pages<0||total<0||total>0&&pages==0) failure("Invalid pagination metadata")
            if (expected==null) { expected=pages to total; if(pages>100) failure("School result exceeds the explicit page limit") }
            else if (expected!=pages to total) failure("Result totals changed during pagination; refresh required")
            for (i in 0 until rows.length()) {
                val row=rows.optJSONObject(i) ?: failure("Invalid classroom row")
                val code=row.optString("cdbh",""); val name=row.optString("cdmc","")
                if (code.isEmpty()||name.isEmpty()||!seen.add(code)) failure("Missing identity or duplicate classroom across pages")
                rooms.put(JSONObject().put("code",code).put("name",name).put("building",row.optString("lh","")).put("campus",row.optString("xqmc","")).put("capacity",row.opt("zws")?:JSONObject.NULL))
            }
            if (page>=pages) { if(rooms.length()!=total||total==0&&pages !in listOf(0,1)) failure("Incomplete result: unique classroom count differs from total"); return JSONObject().put("rooms",rooms).put("pages",pages).put("total",total).put("complete",true) }
            if (rows.length()==0) failure("An intermediate page is empty"); pause()
        }
        failure("Page limit reached without completing the query")
    }
    private fun query(url: String, data: Map<String,String>?, deadline: Long, index:String=EXAM_INDEX, kind:String="考试"): SchoolReply {
        if (now()>=deadline) failure("${kind}查询超时，尚未查全，请稍后重试","UPSTREAM_TIMEOUT")
        val r=request(if(data==null)"GET" else "POST",url,data,if(data==null)emptyMap() else mapOf("Referer" to index,"X-Requested-With" to "XMLHttpRequest"))
        if (r.status in listOf(401,403,901)||r.url.contains("/users/sign_in")||r.url.contains("/login_")||r.url.toHttpUrl().host!="jw.vpn.czjtu.edu.cn") failure("学校登录已失效，请重新连接学校","AUTH_EXPIRED")
        if (r.status!=200) failure("学校${kind}服务返回错误（${r.status}）","UPSTREAM_HTTP")
        val p=doc(r)
        if (captcha(p)) failure("学校需要验证码，请先在官方页面完成验证","CAPTCHA_REQUIRED")
        if (login(p)) failure("学校登录已失效，请重新连接学校","AUTH_EXPIRED")
        return r
    }
    fun exams(config: JSONObject, year:String=config.getJSONObject("defaults").getString("xnm"),
              term:String=config.getJSONObject("defaults").getString("xqm"), scheduledOnly:Boolean=false): JSONObject {
        val deadline=now()+50000; val p=doc(query(EXAM_INDEX,null,deadline))
        if(listOf("tabGrid","cx_xnm","cx_xqm").any { p.getElementById(it)==null }||p.getElementById("isXs")?.attr("value")!="true") failure("学校未开放个人考试查询，请到学校页面确认","EXAMS_UNAVAILABLE")
        val conditions=mapOf("xnm" to year,"xqm" to term,"ksmcdmb_id" to "","kch" to "","kc" to "","ksrq" to "","kkbm_id" to "")
        val sources=mutableListOf(EXAM_QUERY to false); if(!scheduledOnly&&p.getElementById("wpkskcGrid")!=null)sources.add("$SCHOOL/kwgl/kscx_cxWpkskcList.html?doType=query&gnmkdm=N358105" to true)
        val exams=JSONArray()
        for ((url,unarranged) in sources) {
            for(row in gridRows(url,conditions,deadline)){
                for((key,want) in listOf("xnm" to year,"xqm" to term))if(!row.isNull(key)&&row.optString(key)!=""&&row.optString(key)!=want)failure("学校返回的考试学期不一致，请重新查询")
                if(listOf("xh_id" to (p.getElementById("xh_id")?.attr("value")?:""),"xh" to config.optString("account")).any { (key,want) -> !row.isNull(key)&&row.optString(key)!=""&&row.optString(key)!=want })failure("学校返回的考试账号不一致，请重新连接学校","AUTH_REQUIRED")
                val name=examText(row.opt("kcmc"));if(name.isEmpty())failure("学校考试记录缺少课程名称，请重新查询")
                val notes=mutableListOf<String>();if(unarranged)notes.add("尚未安排考试")
                for((key,label) in listOf("ksbz" to "备注","ksfs" to "考试方式","khfs" to "考核方式")) {val text=examText(row.opt(key));if(text.isNotEmpty())notes.add("$label：$text")}
                exams.put(JSONObject().put("name",name).put("time",examText(row.opt("kssj"))).put("location",examText(row.opt("cdmc")))
                    .put("seat",if(p.getElementById("xskszh")?.attr("value")=="1")examText(row.opt("zwh")) else "").put("kind",examText(row.opt("ksmc"))).put("note",notes.joinToString("；")).apply{if(scheduledOnly)put("code",examText(row.opt("kch")))})
            }
        }
        val n=mapOf("3" to "1","12" to "2","16" to "3")[term]
        return JSONObject().put("complete",true).put("exams",exams).put("checkedAt",Instant.ofEpochMilli(now()).toString()).put("termLabel",if(n!=null)"$year-${year.toInt()+1}学年第${n}学期" else "${year}学年")
    }
    private fun gridRows(url:String,conditions:Map<String,String>,deadline:Long,index:String=EXAM_INDEX,kind:String="考试"):List<JSONObject>{
        val rows=mutableListOf<JSONObject>()
        var expected: Pair<Int,Int>?=null; val seen=mutableSetOf<String>(); var count=0
        for(page in 1..100) {
            val r=query(url,conditions+mapOf("_search" to "false","nd" to now().toString(),"queryModel.currentPage" to page.toString(),"queryModel.showCount" to "100","queryModel.sortName" to "","queryModel.sortOrder" to "asc","time" to "1"),deadline,index,kind)
            if(!r.mime.lowercase().contains("json"))failure("学校没有返回${kind}数据，请到学校页面确认后重试")
            val d=try { JSONObject(r.body) } catch (_:Exception) { failure("学校${kind}数据无法读取，请稍后重试") }
            if(listOf("currentPage","totalPage","totalResult").any { !Regex("\\d+").matches(d.opt(it).toString()) })failure("学校${kind}分页格式异常，尚未查全")
            val current=d.getInt("currentPage");val pages=d.getInt("totalPage");val total=d.getInt("totalResult");val items=d.optJSONArray("items")
            if(current!=page||pages !in 0..100||total<0||total>0&&pages==0||items==null||(0 until items.length()).any { items.optJSONObject(it)==null })failure("学校${kind}分页格式异常，尚未查全")
            if(expected!=null&&expected!=pages to total)failure("学校${kind}列表发生变化，请重新查询");expected=pages to total
            for(i in 0 until items.length()) {
                val row=items.getJSONObject(i)
                if(!seen.add(ordered(row)))failure("学校${kind}分页出现重复记录，尚未查全");count++
                rows.add(row)
            }
            if(page>=pages){if(count!=total)failure("学校${kind}记录数量不完整，请重新查询");return rows}
            if(items.length()==0)failure("学校${kind}分页缺少记录，尚未查全");pause()
        }
        failure("学校${kind}分页未能查全")
    }
    fun grades(config:JSONObject,term:GradeTerm):JSONObject {
        val deadline=now()+50000
        val page=doc(query(GRADE_INDEX,null,deadline,GRADE_INDEX,"成绩"))
        if(listOf("tabGrid","xnm","xqm").any{page.getElementById(it)==null}||page.getElementById("jsxx")?.attr("value")!="xs")
            failure("学校未开放个人成绩查询","GRADES_UNAVAILABLE")
        val rows=JSONArray();val voided=JSONArray()
        val fields=mapOf("xnm" to term.year,"xqm" to term.term,"kcbj" to "")
        for(row in gridRows(GRADE_QUERY,fields,deadline,GRADE_INDEX,"成绩")){
            if(row.optString("xnm")!=term.year||row.optString("xqm")!=term.term)failure("学校返回的成绩学期不一致","GRADES_UNAVAILABLE")
            if(!row.isNull("xh")&&row.optString("xh").isNotEmpty()&&row.optString("xh")!=config.optString("account"))
                failure("学校返回的成绩账号不一致","AUTH_REQUIRED")
            val grade=GradePolling.parse(row)
            if(grade!=null)rows.put(grade)else {
                val name=examText(row.opt("kcmc"))
                val code=examText(row.opt("kch")).ifEmpty{examText(row.opt("kch_id"))}
                if(name.isNotEmpty()||code.isNotEmpty())voided.put(JSONObject().put("name",name).put("code",code))
            }
        }
        return JSONObject().put("year",term.year).put("term",term.term).put("label",term.label).put("rows",rows).apply{if(voided.length()>0)put("voidedCourses",voided)}
    }
    fun day(config: JSONObject, building: String, date: String): JSONObject {
        val start=now();val periods=JSONObject()
        for(period in 1..12) {
            if(now()-start>=50000)failure("教室查询超时，尚未查全所选节次","UPSTREAM_TIMEOUT")
            val tick=now();val result=rooms(conditions(config,building,date,period),100)
            result.put("period",period).put("elapsedSeconds",(now()-tick)/1000.0).put("checkedAt",Instant.ofEpochMilli(now()).toString());periods.put(period.toString(),result)
        }
        return JSONObject().put("periods",periods).put("queriedPeriods",JSONArray((1..12).toList())).put("fullDay",true).put("complete",true).put("completedAt",Instant.ofEpochMilli(now()).toString()).put("elapsedSeconds",(now()-start)/1000.0)
    }
    companion object {
        fun conditions(config: JSONObject, building: String, date: String, period: Int): Map<String,String> {
            val day=try { LocalDate.parse(date) } catch (_:Exception) { failure("日期无效","INVALID_REQUEST") }
            if(period !in 1..12)failure("节次无效","INVALID_REQUEST")
            if(date<config.getString("minDate")||date>config.getString("maxDate"))failure("日期超出学校允许范围","INVALID_REQUEST")
            val buildings=config.getJSONArray("buildings");if((0 until buildings.length()).none { buildings.getJSONObject(it).getString("value")==building })failure("教学楼无效","INVALID_REQUEST")
            val anchor=(config.getInt("week")-1)*7+config.getInt("weekday")-1+ChronoUnit.DAYS.between(LocalDate.parse(config.getString("schoolDate")),day).toInt()
            if(anchor !in 0 until 140)failure("教学周无效","INVALID_REQUEST")
            val defaults=config.getJSONObject("defaults");return defaults.keys().asSequence().associateWith { defaults.getString(it) }+mapOf("lh" to building,"zcd" to (1 shl (anchor/7)).toString(),"xqj" to (anchor%7+1).toString(),"jcd" to (1 shl (period-1)).toString())
        }
        private fun encrypt(password: String, modulus: String, exponent: String): String {
            val n=BigInteger(1,Base64.getDecoder().decode(modulus));val e=BigInteger(1,Base64.getDecoder().decode(exponent));val width=(n.bitLength()+7)/8
            val message=password.toByteArray(Charsets.UTF_8);val padding=width-message.size-3
            if(padding<8)failure("Password exceeds RSA input length","INVALID_REQUEST")
            val bytes=ByteArray(width);bytes[1]=2;val rng=SecureRandom()
            for(i in 0 until padding){var b=0;while(b==0)b=rng.nextInt(256);bytes[i+2]=b.toByte()};message.copyInto(bytes,padding+3)
            val result=BigInteger(1,bytes).modPow(e,n).toByteArray();val out=ByteArray(width);val skip=if(result.size>width)result.size-width else 0;result.copyInto(out,width-(result.size-skip),skip)
            bytes.fill(0);message.fill(0);return Base64.getEncoder().encodeToString(out)
        }
        private fun examText(value: Any?): String {
            if(value==null||value==JSONObject.NULL)return ""
            if(value !is String&&value !is Number)failure("学校考试字段格式异常，请稍后重新查询")
            return Jsoup.parse(value.toString()).text().trim().replace(Regex("\\s+")," ")
        }
        private fun ordered(value: Any?): String = when(value) {
            is JSONObject -> value.keys().asSequence().sorted().joinToString(",","{","}") { JSONObject.quote(it)+":"+ordered(value.get(it)) }
            is JSONArray -> (0 until value.length()).joinToString(",","[","]") { ordered(value.get(it)) }
            else -> JSONArray().put(value).toString().let { it.substring(1,it.length-1) }
        }
    }
}

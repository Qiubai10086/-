package io.github.qiubai10086.chazhi

import org.json.JSONArray
import org.json.JSONObject
import org.jsoup.Jsoup
import java.time.Instant

internal class BackgroundTimetable(private val wire:SchoolWire,private val now:()->Long,private val pause:()->Unit,private val stopped:()->Boolean) {
    private val index="$SCHOOL/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N253508&layout=default"
    private val deadline=now()+50000
    private fun text(v:Any?):String {if(v==null||v==JSONObject.NULL)return "";if(v !is String&&v !is Number)failure("学校课表字段格式异常，请稍后重新查询");return Jsoup.parse(v.toString()).text().trim().replace(Regex("\\s+")," ")}
    private fun flag(v:Any?):Boolean?=when(v){true,1,"1","true"->true;false,0,"0","false"->false;else->null}
    private fun query(url:String,data:Map<String,String>?=null):String {
        if(stopped())failure("课表查询已停止","CANCELLED");if(now()>=deadline)failure("本次课表查询超时，尚未查全，请稍后重试","UPSTREAM_TIMEOUT")
        val r=wire.request(if(data==null)"GET"else"POST",url,data,if(data==null)emptyMap()else mapOf("Referer" to index,"X-Requested-With" to "XMLHttpRequest"))
        if(r.status in listOf(401,403,901)||r.url.contains("/users/sign_in")||r.url.contains("/login_")||!r.url.startsWith("$SCHOOL/"))failure("学校登录已失效，请重新连接学校","AUTH_EXPIRED")
        if(r.status!=200)failure("学校课表服务返回错误（${r.status}）","UPSTREAM_HTTP")
        if(Jsoup.parse(r.body).select("input[name]").any {it.attr("name") in listOf("yhm","mm","user[login]")})failure("学校登录已失效，请重新连接学校","AUTH_EXPIRED")
        if(data!=null&&!r.mime.lowercase().contains("json"))failure("学校没有返回课表数据，请到学校页面确认后重试")
        return r.body
    }
    private fun json(url:String,data:Map<String,String>):JSONObject=try{JSONObject(query(url,data))}catch(e:BackgroundSchoolFailure){throw e}catch(_:Exception){failure("学校课表数据无法读取，请稍后重试")}
    fun fetch(config:JSONObject):JSONObject {
        val page=Jsoup.parse(query(index));if(page.getElementById("ajaxForm")==null||page.getElementById("search_go")==null)failure("学校未返回个人课表页面，请重新连接学校后重试","AUTH_REQUIRED")
        val fields=page.select("input[id],input[name]").associate {it.id().ifEmpty{it.attr("name")} to it.attr("value")};if(fields["sfxyyzm"]=="1")failure("学校课表查询需要验证码，请到学校页面完成验证","CAPTCHA_REQUIRED")
        val defaults=config.getJSONObject("defaults");val payload=mapOf("xnm" to defaults.getString("xnm"),"xqm" to defaults.getString("xqm"),"kzlx" to "ck","xsdm" to (fields["xsdm"]?:""))
        val d=json("$SCHOOL/kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N253508",payload)
        val student=d.optJSONObject("xsxx");if(student==null||student.length()==0)failure("学校未返回本学期学生信息，暂时不能查询课程表","TIMETABLE_UNAVAILABLE")
        if(config.optString("account").isNotEmpty()&&student.optString("XH").isNotEmpty()&&config.getString("account").trim()!=student.getString("XH").trim())failure("学校返回的账号与当前登录账号不一致，请重新连接学校","AUTH_REQUIRED")
        for((key,wanted)in listOf("XNM" to payload["xnm"],"XQM" to payload["xqm"]))if(student.optString(key).isNotEmpty()&&student.getString(key)!=wanted)failure("学校返回的课表学期与查询学期不一致，请重新查询")
        if(flag(d.opt("xnxqsfkz"))==true)failure("学校当前不允许查看本学期课表","TIMETABLE_UNAVAILABLE")
        for((key,message)in listOf("xkkg" to "学校尚未开放本学期课表","jfckbkg" to "学校暂未允许查询课表，请到教务系统确认")){val state=flag(d.opt(key))?:failure("学校课表查询状态不完整，请稍后重试");if(!state)failure(message,"TIMETABLE_UNAVAILABLE")}
        fun rows(key:String):List<JSONObject>{val raw=d.opt(key)?:return emptyList();val a=raw as? JSONArray?:failure("学校课表列表格式异常，请稍后重试");return (0 until a.length()).map {a.optJSONObject(it)?:failure("学校课表列表格式异常，请稍后重试")}}
        val courses=JSONArray();for(row in rows("kbList")){val name=text(row.opt("kcmc"));if(name.isEmpty())failure("学校课表缺少课程名称，未能完整读取")
            val day=row.opt("xqj").toString().toIntOrNull();val period=Regex("^\\s*(\\d+)(?:\\s*-\\s*(\\d+))?\\s*$").matchEntire(row.optString("jcor"));val a=period?.groupValues?.get(1)?.toIntOrNull();val b=period?.groupValues?.get(2)?.takeIf{it.isNotEmpty()}?.toIntOrNull()?:a
            val locations=mutableListOf<String>();if(fields["kbddsfxsxq"]=="1")locations.add(text(row.opt("xqmc")));if(fields["kbsfxslh"]=="1")locations.add(text(row.opt("lh")));locations.add(text(row.opt("cdmc")));val weekText=text(row.opt("zcd"))
            courses.put(JSONObject().put("name",name).put("teacher",text(row.opt("xm"))).put("location",locations.filter {it.isNotEmpty()}.joinToString(" ")).put("weekday",if(day in 1..7)day else JSONObject.NULL)
                .put("periods",if(a!=null&&b!=null&&a in 1..12&&b in a..12)JSONArray((a..b).toList())else JSONObject.NULL).put("weeks",weeks(weekText)?:JSONObject.NULL).put("weekText",weekText).put("periodText",text(row.opt("jc")).ifEmpty{text(row.opt("jcs"))}).put("adjusted",flag(row.opt("jxbsftkbj"))==true).put("tentative",fields["xskbcxsfklsx"]=="1"&&flag(row.opt("sxbj"))!=true))
        }
        val extra=JSONArray();fun add(kind:String,value:String){if(value.isEmpty())failure("学校实践或其它课程信息不完整，未能完整读取");extra.put(JSONObject().put("kind",kind).put("text",value))}
        for(r in rows("sjkList")){val practice=flag(r.opt("sfsjk"))==true;add(if(practice)"实践课程"else"其它课程",text(r.opt(if(practice)"sjkcgs"else"qtkcgs")))}
        for(r in rows("jxhjkcList")){val value=text(r.opt("jxhjkcgs"));if(value.isEmpty())failure("学校教学环节信息不完整，未能完整读取");add("教学环节",value)}
        val labs=listOf(listOf("sycjlrtabGrid","/xssygl/sykbcx_cxSykbcxxsIndex.html?doType=query&gnmkdm=N253508","实验课程","xmz_id","kcmc,xmmc,syfzmc,sksjdd,jsxm,dycdxq"),listOf("kfxsycjlrtabGrid","/jssygl/sykbcx_cxKfxSykbcxIndex.html?doType=query&gnmkdm=N253508","开放性实验课程","id","xmmc,sysmc,cdmc,kfsjdd,skxx,jsxm"))
        for(lab in labs){if(page.getElementById(lab[0])==null)continue;var expected:Pair<Int,Int>?=null;var count=0;val seen=mutableSetOf<String>()
            for(n in 1..100){val result=json(SCHOOL+lab[1],payload+mapOf("_search" to "false","queryModel.currentPage" to "$n","queryModel.showCount" to "100"))
                if(listOf("currentPage","totalPage","totalResult").any {result.isNull(it)||result.opt(it).toString().toIntOrNull()==null})failure("学校实验课分页格式异常，未能查全")
                val pages=result.getInt("totalPage");val total=result.getInt("totalResult");val items=result.optJSONArray("items")
                if(result.getInt("currentPage")!=n||pages !in 0..100||total<0||total>0&&pages==0||items==null)failure("学校实验课分页异常，未能查全")
                if(expected!=null&&expected!=pages to total)failure("学校实验课结果在查询期间发生变化，请刷新");expected=pages to total
                for(i in 0 until items.length()){val row=items.optJSONObject(i)?:failure("学校实验课记录格式异常，未能查全");val id=text(row.opt(lab[3]));if(id.isNotEmpty()&&!seen.add(id))failure("学校实验课分页有重复记录，未能查全");val content=lab[4].split(',').map{text(row.opt(it))}.filter{it.isNotEmpty()}.joinToString(" · ");if(content.isEmpty())failure("学校实验课程内容为空，未能完整读取");add(lab[2],content);count++}
                if(n>=pages){if(count!=total||total==0&&pages !in 0..1)failure("学校实验课数量不一致，未能查全");break};if(items.length()==0)failure("学校实验课分页缺少记录，未能查全");pause()
            }
        }
        val selected=listOf("kbList","sjkList","jxhjkcList").flatMap(::rows)
            .filter{row->text(row.opt("khfsmc")) !in listOf("无考核","不考核","无需考核")&&text(row.opt("cjsfzf")) !in listOf("是","1","作废","已作废")}
            .map{row->JSONObject().put("name",text(row.opt("kcmc"))).put("code",text(row.opt("kch")).ifEmpty{text(row.opt("kch_id"))})}
        val gradeCourses=if(student.optString("XNM")==payload["xnm"]&&student.optString("XQM")==payload["xqm"]&&
            selected.isNotEmpty()&&selected.all{it.getString("name").isNotEmpty()||it.getString("code").isNotEmpty()})JSONArray(selected)else null
        val year=text(student.opt("XNMC"));val term=text(student.opt("XQMMC"));return JSONObject().put("courses",courses).put("extraCourses",extra).put("complete",true).put("checkedAt",Instant.ofEpochMilli(now()).toString()).put("termLabel",if(year.isNotEmpty()&&term.isNotEmpty())"${year}学年第${term}学期"else"本学期").put("gradeCourses",gradeCourses)
    }
    companion object {
        fun weeks(raw:String):JSONArray? {
            val value=raw.replace(Regex("\\s"),"").replace('（','(').replace('）',')').replace('、',',').replace('，',',').replace(Regex("[－—–～~]"),"-");val out=sortedSetOf<Int>()
            for(part in value.split(',')){val m=Regex("^第?(\\d+)(?:-(\\d+))?(?:周)?(?:\\(([单双])(?:周)?\\)|([单双])周?)?$").matchEntire(part)?:return null;val a=m.groupValues[1].toIntOrNull()?:return null;val b=m.groupValues[2].takeIf{it.isNotEmpty()}?.toIntOrNull()?:a;if(a<1||b<a||b>60)return null;val parity=(m.groupValues[3]+m.groupValues[4]);for(n in a..b)if(parity.isEmpty()||n%2==if(parity=="单")1 else 0)out.add(n)};return if(out.isEmpty())null else JSONArray(out.toList())
        }
    }
}

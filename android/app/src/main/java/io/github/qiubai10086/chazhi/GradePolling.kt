package io.github.qiubai10086.chazhi

import org.json.JSONArray
import org.json.JSONObject
import org.jsoup.Jsoup
import java.text.Normalizer
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

internal data class GradeTerm(val year:String,val term:String){
    val key get()="$year|$term"
    val label get()="$year-${year.toInt()+1}学年第${mapOf("3" to 1,"12" to 2,"16" to 3)[term]}学期"
    fun previous()=when(term){"3"->GradeTerm((year.toInt()-1).toString(),"12");"12"->GradeTerm(year,"3");else->null}
    fun next()=when(term){"3"->GradeTerm(year,"12");"12"->GradeTerm((year.toInt()+1).toString(),"3");else->null}
}
internal data class MakeupWindow(val old:GradeTerm,val next:GradeTerm,val opening:LocalDate){
    val id get()=next.key
    fun includes(date:LocalDate)=!date.isBefore(opening.minusWeeks(3))&&date.isBefore(opening.plusDays(15))
}
internal object GradePolling {
    val schoolZone:ZoneId=ZoneId.of("Asia/Shanghai")
    private val termStarts=mapOf("2026|3" to "2026-09-07","2026|12" to "2027-03-08")
    private val clock=Regex("(?<!\\d)([01]?\\d|2[0-3])[:：]([0-5]\\d)(?!\\d)")
    private val examDate=Regex("(\\d{4})[-年/](\\d{1,2})[-月/](\\d{1,2})(?:日)?")
    private fun norm(value:String)=Normalizer.normalize(value,Normalizer.Form.NFKC).filterNot(Char::isWhitespace).uppercase()
    private fun text(row:JSONObject,key:String):String {
        if(row.isNull(key))return ""
        val value=row.opt(key)
        if(value !is String&&value !is Number)failure("学校成绩字段格式异常","GRADES_UNAVAILABLE")
        return Jsoup.parse(value.toString()).text().trim()
    }
    private fun number(value:String)=value.takeIf{Regex("[0-9]+(?:\\.[0-9]+)?").matches(it)}?.toDoubleOrNull()?.takeIf{it.isFinite()}
    private fun items(value:JSONArray?)=if(value==null)emptyList() else (0 until value.length()).map{value.getJSONObject(it)}
    fun current(config:JSONObject):GradeTerm? {
        val defaults=config.getJSONObject("defaults")
        val year=defaults.optString("xnm")
        val term=defaults.optString("xqm")
        return if(Regex("[0-9]{4}").matches(year)&&term in listOf("3","12","16"))GradeTerm(year,term)else null
    }
    fun parse(row:JSONObject):JSONObject? {
        if(text(row,"cjsfzf") in listOf("是","1","作废","已作废"))return null
        val name=text(row,"kcmc").ifEmpty{failure("学校成绩记录缺少课程名称","GRADES_UNAVAILABLE")}
        val score=text(row,"cj")
        val percentage=number(text(row,"bfzcj"))?:number(score)
        return JSONObject().put("name",name).put("code",text(row,"kch")).put("type",text(row,"kcxzmc"))
            .put("credits",number(text(row,"xf"))?:JSONObject.NULL).put("score",score.ifEmpty{null}?:JSONObject.NULL)
            .put("failed",score.isNotEmpty()&&(percentage?.let{it<60}?: (score=="不及格")))
    }
    private fun sameCourse(a:JSONObject,b:JSONObject):Boolean {
        val code=norm(a.optString("code"))
        val name=norm(a.optString("name"))
        return code.isNotEmpty()&&code==norm(b.optString("code"))||name.isNotEmpty()&&name==norm(b.optString("name"))
    }
    fun term(snapshot:JSONObject?,term:GradeTerm):JSONObject?=items(snapshot?.optJSONArray("terms"))
        .firstOrNull{it.optString("year")==term.year&&it.optString("term")==term.term}
    fun withTerm(snapshot:JSONObject?,term:GradeTerm,record:JSONObject,now:Instant,markFresh:Boolean):JSONObject {
        val previous=items(term(snapshot,term)?.optJSONArray("rows"))
        val next=items(record.getJSONArray("rows"))
        val fresh=JSONArray()
        val unique=mutableListOf<JSONObject>()
        for(row in next){
            val i=unique.indexOfFirst{sameCourse(it,row)}
            if(i<0)unique.add(row)
            else if(unique[i].isNull("score")&&!row.isNull("score")||unique[i].optBoolean("failed")&&!row.isNull("score")&&!row.optBoolean("failed"))unique[i]=row
        }
        for(row in unique){
            val isNew=markFresh&&!row.isNull("score")&&previous.none{sameCourse(it,row)&&!it.isNull("score")}
            fresh.put(JSONObject(row.toString()).put("fresh",isNew))
        }
        val terms=items(snapshot?.optJSONArray("terms")).filterNot{it.optString("year")==term.year&&it.optString("term")==term.term}
        return JSONObject().put("complete",true).put("checkedAt",now.toString()).put("terms",JSONArray(terms+JSONObject(record.toString()).put("rows",fresh)))
    }
    fun freshCount(snapshot:JSONObject,term:GradeTerm)=items(term(snapshot,term)?.optJSONArray("rows")).count{it.optBoolean("fresh")}
    fun failures(snapshot:JSONObject?,term:GradeTerm)=items(term(snapshot,term)?.optJSONArray("rows")).filter{it.optBoolean("failed")}
    fun allIssued(timetable:JSONObject?,exams:JSONObject,grades:JSONObject?):Boolean {
        if(timetable?.optBoolean("complete")!=true)return false
        val names=items(timetable.optJSONArray("courses"))+items(exams.optJSONArray("exams"))
        val issued=items(grades?.optJSONArray("rows")).filterNot{it.isNull("score")}
        return names.isNotEmpty()&&names.all{course->issued.any{sameCourse(course,it)}}
    }
    private fun date(value:String):LocalDate? {
        val match=examDate.find(value)?:return null
        return runCatching{LocalDate.of(match.groupValues[1].toInt(),match.groupValues[2].toInt(),match.groupValues[3].toInt())}.getOrNull()
    }
    fun ended(exams:JSONObject,now:Instant,start:LocalDate?):Boolean {
        val rows=items(exams.optJSONArray("exams"))
        return exams.optBoolean("complete")&&rows.isNotEmpty()&&rows.all{row->
            val time=row.optString("time")
            val day=date(time)?:return@all false
            if(start!=null&&day.isBefore(start))return@all false
            val clocks=clock.findAll(time).map{LocalTime.of(it.groupValues[1].toInt(),it.groupValues[2].toInt())}.toList()
            val end=when{
                clocks.size==2&&clocks[0]<clocks[1]->day.atTime(clocks[1])
                clocks.size==1->day.plusDays(1).atStartOfDay()
                else->return@all false
            }
            !now.isBefore(end.atZone(schoolZone).toInstant())
        }
    }
    fun due(last:Long,now:Instant,zone:ZoneId)=now.atZone(zone).hour in 8 until 22&&
        (last<=0||Duration.between(Instant.ofEpochMilli(last),now)>=Duration.ofHours(3))
    fun termStart(config:JSONObject,term:GradeTerm):LocalDate? {
        val date=config.optJSONObject("termStarts")?.optString(term.key).orEmpty().ifBlank{termStarts[term.key].orEmpty()}
        if(date.isNotEmpty())return runCatching{LocalDate.parse(date)}.getOrNull()
        val week=config.optInt("week")
        val weekday=config.optInt("weekday")
        if(term!=current(config)||week<=0||weekday !in 1..7)return null
        return runCatching{LocalDate.parse(config.getString("schoolDate")).minusDays((week-1L)*7+weekday-1)}.getOrNull()
    }
    fun makeupWindow(config:JSONObject,term:GradeTerm,date:LocalDate):MakeupWindow? =
        listOfNotNull(term.previous()?.let{it to term},term.next()?.let{term to it}).firstNotNullOfOrNull{(old,next)->
            termStart(config,next)?.let{MakeupWindow(old,next,it)}?.takeIf{it.includes(date)}
        }
    fun matchMakeups(window:MakeupWindow,failures:List<JSONObject>,first:JSONObject,second:JSONObject):List<JSONObject> =
        (items(first.optJSONArray("exams"))+items(second.optJSONArray("exams")))
            .filter{row->date(row.optString("time"))?.let(window::includes)==true&&failures.any{sameCourse(row,it)}}
            .distinctBy(::occurrence)
            .map{JSONObject(it.toString()).put("makeup",true)}
    private fun occurrence(row:JSONObject)=listOf(norm(row.optString("name")),row.optString("time"),norm(row.optString("location")))
    fun newMakeups(previous:JSONObject?,next:List<JSONObject>,ordinary:JSONObject):List<JSONObject>{
        val known=(items(previous?.optJSONArray("exams"))+items(ordinary.optJSONArray("exams"))).map(::occurrence).toSet()
        return next.filter{occurrence(it) !in known}
    }
}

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
    private val enteredTime=Regex("""([0-9]{4})[-/]([0-9]{1,2})[-/]([0-9]{1,2})(?:[ T]([01]?[0-9]|2[0-3]):([0-5][0-9])(?::[0-5][0-9](?:\.[0-9]+)?)?)?""")
    fun entryTime(value:String):String? {
        val m=enteredTime.matchEntire(value)?:return null
        val (year,month,day,hour,minute)=m.destructured
        val date=runCatching{LocalDate.of(year.toInt(),month.toInt(),day.toInt())}.getOrNull()?:return null
        return if(hour.isEmpty())date.toString() else "$date ${hour.padStart(2,'0')}:$minute"
    }
    fun parse(row:JSONObject):JSONObject? {
        if(text(row,"cjsfzf") in listOf("是","1","作废","已作废"))return null
        val name=text(row,"kcmc").ifEmpty{failure("学校成绩记录缺少课程名称","GRADES_UNAVAILABLE")}
        val score=text(row,"cj")
        val percentage=number(text(row,"bfzcj"))?:number(score)
        val enteredAt=if(score.isNotEmpty())entryTime(text(row,"cjbdsj"))?:entryTime(text(row,"tjsj")) else null
        return JSONObject().put("name",name).put("code",text(row,"kch").ifEmpty{text(row,"kch_id")}).put("type",text(row,"kcxzmc"))
            .put("credits",number(text(row,"xf"))?:JSONObject.NULL).put("score",score.ifEmpty{null}?:JSONObject.NULL)
            .put("failed",score.isNotEmpty()&&(percentage?.let{it<60}?: (score=="不及格"))).put("enteredAt",enteredAt)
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
            val i=unique.indexOf(matchCourse(row,unique,true))
            if(i<0)unique.add(row)
            else if(unique[i].isNull("score")&&!row.isNull("score")||unique[i].optBoolean("failed")&&!row.isNull("score")&&!row.optBoolean("failed"))unique[i]=row
        }
        for(row in unique){
            val isNew=markFresh&&!row.isNull("score")&&matchCourse(row,previous.filterNot{it.isNull("score")},true)==null
            fresh.put(JSONObject(row.toString()).put("fresh",isNew))
        }
        val latestEntry=next.map{it.optString("enteredAt")}.filter{it.isNotEmpty()}.maxOrNull()
        val terms=items(snapshot?.optJSONArray("terms")).filterNot{it.optString("year")==term.year&&it.optString("term")==term.term}
        return JSONObject().put("complete",true).put("checkedAt",now.toString()).put("terms",JSONArray(terms+JSONObject(record.toString()).put("rows",fresh).put("latestEntry",latestEntry)))
    }
    fun freshCount(snapshot:JSONObject,term:GradeTerm)=items(term(snapshot,term)?.optJSONArray("rows")).count{it.optBoolean("fresh")}
    fun failures(snapshot:JSONObject?,term:GradeTerm)=items(term(snapshot,term)?.optJSONArray("rows")).filter{it.optBoolean("failed")}
    private fun code(row:JSONObject)=norm(row.optString("code"))
    private fun name(row:JSONObject)=norm(row.optString("name"))
    private fun uniqueCourses(rows:List<JSONObject>):List<JSONObject>{
        val coded=rows.filter{code(it).isNotEmpty()}.distinctBy(::code)
        val names=coded.map(::name).toSet()
        return coded+rows.filter{code(it).isEmpty()&&name(it).isNotEmpty()&&name(it) !in names}.distinctBy(::name)
    }
    private fun matchCourse(course:JSONObject,rows:List<JSONObject>,allowName:Boolean):JSONObject? {
        val id=code(course)
        val label=name(course)
        val exact=if(id.isNotEmpty())rows.find{code(it)==id}else null
        return exact?:if(allowName&&label.isNotEmpty())rows.filter{name(it)==label&&(id.isEmpty()||code(it).isEmpty())}.singleOrNull()else null
    }
    fun allIssued(timetable:JSONObject?,grades:JSONObject?):Boolean {
        if(timetable?.optBoolean("complete")!=true||grades==null)return false
        val roster=uniqueCourses(items(timetable.optJSONArray("gradeCourses")))
        val scores=uniqueCourses(items(grades.optJSONArray("rows")).filterNot{it.isNull("score")})
        val voided=uniqueCourses(items(grades.optJSONArray("voidedCourses")))
        val used=mutableSetOf<JSONObject>()
        for(course in roster){
            val allowName=roster.count{name(it)==name(course)}==1
            val score=matchCourse(course,scores,allowName)
            if(score!=null&&used.add(score))continue
            if(matchCourse(course,voided,allowName)==null)return false
        }
        return roster.isNotEmpty()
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
    fun inTerm(config:JSONObject,term:GradeTerm,schoolDate:LocalDate):Boolean {
        val end=runCatching{LocalDate.parse(config.optString("maxDate"))}.getOrNull()
            ?:term.next()?.let{termStart(config,it)?.minusDays(1)}
        return end==null||!schoolDate.isAfter(end)
    }
    fun due(last:Long,now:Instant,zone:ZoneId,rosterIssued:Boolean):Boolean {
        val localNow=now.atZone(zone)
        if(localNow.hour !in 8 until 22)return false
        if(last<=0)return true
        val previous=Instant.ofEpochMilli(last)
        return if(rosterIssued)previous.atZone(zone).toLocalDate().isBefore(localNow.toLocalDate())
            else Duration.between(previous,now)>=Duration.ofHours(3)
    }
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

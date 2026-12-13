package io.github.qiubai10086.chazhi

import org.json.JSONArray
import org.json.JSONObject
import java.time.*

internal data class ReminderEvent(val key:String,val channel:String,val at:Long,val title:String,val body:String,val target:JSONObject) {
    fun json()=JSONObject().put("key",key).put("channel",channel).put("at",at).put("title",title).put("body",body).put("target",target)
    companion object {fun from(j:JSONObject)=ReminderEvent(j.getString("key"),j.getString("channel"),j.getLong("at"),j.getString("title"),j.getString("body"),j.getJSONObject("target"))}
}
internal data class SchoolOccurrence(val key:String,val name:String,val at:Long,val end:Long,val location:String,val detail:String,val target:JSONObject)

/** Pure calendar calculations. School dates/times are China time; delivery/quiet hours use the device zone. */
internal object ReminderPlan {
    val schoolZone:ZoneId=ZoneId.of("Asia/Shanghai")
    val starts=listOf("08:00","08:50","10:00","10:50","13:30","14:20","15:30","16:20","18:00","18:50","20:00","20:50")
    val ends=listOf("08:45","09:35","10:45","11:35","14:15","15:05","16:15","17:05","18:45","19:35","20:45","21:35")
    private fun JSONArray.ints()=(0 until length()).mapNotNull {opt(it).toString().toIntOrNull()}
fun courses(snapshot:JSONObject?,now:Long,wholeWeeks:Boolean=false):List<SchoolOccurrence> {
        if(snapshot==null)return emptyList()
        val config=snapshot.getJSONObject("config");val data=snapshot.getJSONObject("data");val rows=data.getJSONArray("courses")
        val anchor=LocalDate.parse(config.getString("schoolDate")).minusDays(((config.getInt("week")-1)*7+config.getInt("weekday")-1).toLong())
        val today=Instant.ofEpochMilli(now).atZone(schoolZone).toLocalDate()
        val earliest=if(wholeWeeks)today.minusDays(today.dayOfWeek.value.toLong()-1)else today
        val horizon=today.plusDays(14)
        val out=mutableListOf<SchoolOccurrence>()
        for(i in 0 until rows.length()){
            val row=rows.getJSONObject(i)
            val periods=row.optJSONArray("periods")?.ints()?.sorted()?:continue
            val weekday=row.optInt("weekday")
            if(periods.isEmpty()||periods.any {it !in 1..12}||weekday !in 1..7)continue
            for(week in row.optJSONArray("weeks")?.ints().orEmpty().distinct()){
                val date=anchor.plusWeeks(week.toLong()-1).plusDays(weekday.toLong()-1)
                if(date<earliest||!wholeWeeks&&date>horizon)continue
                val at=date.atTime(LocalTime.parse(starts[periods.first()-1])).atZone(schoolZone).toInstant().toEpochMilli()
                val end=date.atTime(LocalTime.parse(ends[periods.last()-1])).atZone(schoolZone).toInstant().toEpochMilli()
                if(!wholeWeeks&&end<now)continue
                val name=row.getString("name");val key="$date|$name|${row.optString("teacher")}"
                val periodsText=if(periods.size==1)"${periods.first()}" else if(periods.size==periods.last()-periods.first()+1)"${periods.first()}–${periods.last()}" else periods.joinToString("、")
                out.add(SchoolOccurrence(key,name,at,end,row.optString("location"),"第${periodsText}节 ${starts[periods.first()-1]}",JSONObject().put("view","timetable").put("date",date.toString()).put("week",week).put("course",row)))
            }
        }
        val sequence=mutableMapOf<String,Int>()
        return out.sortedBy {it.at}.map {row->val n=sequence.getOrDefault(row.key,0);sequence[row.key]=n+1;row.copy(key="${row.key}|$n")}
    }
    /** Use complete teaching weeks for pairing, then apply the existing notification horizon. */
    fun courseChanges(previous:JSONObject?,next:JSONObject,now:Long):List<String> {
        if(!compareAllowed(previous,next))return emptyList()
        fun teacher(row:SchoolOccurrence)=row.target.getJSONObject("course").optString("teacher").trim()
        fun day(row:SchoolOccurrence)=row.target.getString("date")
        fun periods(row:SchoolOccurrence)=row.target.getJSONObject("course").getJSONArray("periods").ints().distinct().sorted()
        fun sameTime(a:SchoolOccurrence,b:SchoolOccurrence)=day(a)==day(b)&&periods(a)==periods(b)
        fun samePlace(a:SchoolOccurrence,b:SchoolOccurrence)=a.location.trim()==b.location.trim()
        fun group(row:SchoolOccurrence)=row.target.getInt("week") to row.name.trim()

        val old=courses(previous,now,wholeWeeks=true).groupBy(::group)
        val fresh=courses(next,now,wholeWeeks=true).groupBy(::group)
        val matches=listOf<(SchoolOccurrence,SchoolOccurrence)->Boolean>(
            {a,b->sameTime(a,b)&&samePlace(a,b)&&teacher(a)==teacher(b)},
            ::sameTime,
            {a,b->day(a)==day(b)},
            {_,_->true},
        )
        val result=mutableListOf<String>()
        fun record(before:SchoolOccurrence?,after:SchoolOccurrence?){
            if(before?.let {inWindow(it.at,now)}!=true&&after?.let {inWindow(it.at,now)}!=true)return
            val action=when {
                before==null->"新增"
                after==null->"取消"
                !sameTime(before,after)||!samePlace(before,after)||teacher(before)!=teacher(after)->"变动"
                else->return
            }
            val row=after?:requireNotNull(before)
            val week=if(before!=null&&after!=null&&group(before).first!=group(after).first)"第 ${group(row).first} 周 · " else ""
            result.add("$action ${row.name} · $week${row.detail} · ${row.location}")
        }
        val unmatchedOld=mutableListOf<SchoolOccurrence>()
        val unmatchedNew=mutableListOf<SchoolOccurrence>()
        for(key in old.keys+fresh.keys){
            val before=old[key].orEmpty().toMutableList()
            val after=fresh[key].orEmpty().toMutableList()
            for(matchesOccurrence in matches){
                var i=0
                while(i<before.size){
                    val j=after.indexOfFirst {matchesOccurrence(before[i],it)}
                    if(j<0)i++ else record(before.removeAt(i),after.removeAt(j))
                }
            }
            unmatchedOld.addAll(before)
            unmatchedNew.addAll(after)
        }
        val oldSubject=unmatchedOld.groupBy {it.name.trim()}
        val newSubject=unmatchedNew.groupBy {it.name.trim()}
        for(subject in oldSubject.keys+newSubject.keys){
            val before=oldSubject[subject].orEmpty()
            val after=newSubject[subject].orEmpty()
            if(before.size==1&&after.size==1)record(before.single(),after.single())
            else{
                before.forEach {record(it,null)}
                after.forEach {record(null,it)}
            }
        }
        return result
    }
    fun exams(snapshot:JSONObject?,now:Long):List<SchoolOccurrence> {
        val rows=snapshot?.optJSONObject("data")?.optJSONArray("exams")?:return emptyList();val out=mutableListOf<SchoolOccurrence>()
        val pattern=Regex("(?<!\\d)(\\d{4})[-/年](\\d{1,2})[-/月](\\d{1,2})日?(?!\\d)")
        for(i in 0 until rows.length()){val row=rows.getJSONObject(i);val text=java.text.Normalizer.normalize(row.optString("time"),java.text.Normalizer.Form.NFKC);val m=pattern.find(text)?:continue
            val tail=text.substring(m.range.last+1);val clocks=Regex("(?<![\\d:])(\\d{1,2}):(\\d{2})(?![\\d:])").findAll(tail).toList()
            if(clocks.size !in 1..2||clocks.any{it.groupValues[1].toInt()>=24||it.groupValues[2].toInt()>=60})continue
            if(clocks.size==1&&Regex("^\\s*[-–—~～至]").containsMatchIn(tail.substring(clocks[0].range.last+1)))continue
            if(clocks.size==2&&!Regex("^\\s*[-–—~～至]\\s*$").matches(tail.substring(clocks[0].range.last+1,clocks[1].range.first)))continue
            val times=clocks.map{LocalTime.of(it.groupValues[1].toInt(),it.groupValues[2].toInt())};if(times.size==2&&times[1]<times[0])continue
            val g=m.groupValues;val dt=try{LocalDateTime.of(LocalDate.of(g[1].toInt(),g[2].toInt(),g[3].toInt()),times[0])}catch(_:Exception){continue}
            val at=dt.atZone(schoolZone).toInstant().toEpochMilli();if(at<now)continue
            val name=row.getString("name");out.add(SchoolOccurrence("$name|${row.optString("kind")}",name,at,at,row.optString("location"),row.optString("time"),JSONObject().put("view","exams").put("exam",row).put("date",dt.toLocalDate().toString())))
        };return out.sortedBy {it.at}
    }
    fun inWindow(at:Long,now:Long)=at>now&&at<=now+14L*24*60*60*1000
    fun compareAllowed(previous:JSONObject?,next:JSONObject)=previous!=null&&previous.optString("term")==next.optString("term")&&previous.optLong("generation",-1)==next.optLong("generation",-2)
    fun quietDelivery(now:Long,zone:ZoneId):Long {val time=Instant.ofEpochMilli(now).atZone(zone);return when {time.hour>=23->time.toLocalDate().plusDays(1).atTime(7,0).atZone(zone).toInstant().toEpochMilli();time.hour<7->time.toLocalDate().atTime(7,0).atZone(zone).toInstant().toEpochMilli();else->now+1000}}
    fun changes(old:List<SchoolOccurrence>,next:List<SchoolOccurrence>,now:Long):List<String> {
        val before=old.associateBy{it.key};val after=next.associateBy{it.key}
        val out=mutableListOf<String>();for(key in before.keys+after.keys){val previous=before[key];val row=after[key];if(previous?.let{inWindow(it.at,now)}!=true&&row?.let{inWindow(it.at,now)}!=true)continue
            if(row==null&&previous!=null)out.add("取消 ${previous.name} · ${previous.detail} · ${previous.location}")
            else if(row!=null&&previous==null)out.add("新增 ${row.name} · ${row.detail} · ${row.location}")
            else if(row!=null&&previous!=null&&(previous.at!=row.at||previous.location!=row.location||previous.end!=row.end))out.add("变动 ${row.name} · ${row.detail} · ${row.location}")
        };return out
    }
    fun fixed(p:JSONObject,tt:JSONObject?,ex:JSONObject?,now:Long,zone:ZoneId):List<ReminderEvent> {
        val out=mutableListOf<ReminderEvent>();val courses=courses(tt,now);val exams=exams(ex,now)
        fun add(key:String,channel:String,at:Long,title:String,body:String,target:JSONObject){if(inWindow(at,now))out.add(ReminderEvent(key,channel,at,title,body,target))}
        val selected=if(p.optBoolean("firstOnly"))courses.groupBy {it.target.getString("date")}.values.map {it.first()}else courses
        if(p.optBoolean("classes"))for(c in selected){val lead=p.getInt("classLead");add("class|${c.key}","class",c.at-lead*60000L,"${lead} 分钟后 · ${c.name}","${c.location} · ${c.detail}",c.target)}
        if(p.optBoolean("tomorrow"))for((date,rows) in courses.groupBy {it.target.getString("date")}){val at=LocalDate.parse(date).minusDays(1).atTime(LocalTime.parse(p.optString("tomorrowTime","21:00"))).atZone(zone).toInstant().toEpochMilli();add("tomorrow|$date","tomorrow",at,"明天 ${rows.size} 门课",rows.joinToString("\n"){"${it.name} · ${it.detail} · ${it.location}"},rows.first().target)}
        for(e in exams){val date=Instant.ofEpochMilli(e.at).atZone(schoolZone).toLocalDate();val body="${e.detail} · ${e.location} · 记得带学生证"
            if(p.optBoolean("examBefore",p.optBoolean("examDayBefore")||p.optBoolean("examLead"))&&p.optBoolean("examDayBefore"))add("exam-day|${e.key}","exam",date.minusDays(1).atTime(LocalTime.parse(p.optString("examDayBeforeTime","20:00"))).atZone(schoolZone).toInstant().toEpochMilli(),"明天考试 · ${e.name}",body,e.target)
            if(p.optBoolean("examBefore",p.optBoolean("examDayBefore")||p.optBoolean("examLead"))&&p.optBoolean("examLead")){val lead=p.getInt("examLeadMinutes");add("exam-lead|${e.key}","exam",e.at-lead*60000L,"${lead} 分钟后考试 · ${e.name}",body,e.target)}
            if(p.optBoolean("examStudy")){val days=p.optInt("examStudyDays",7);add("exam-study|${e.key}","exam",date.minusDays(days.toLong()).atTime(LocalTime.parse(p.optString("examStudyTime","20:00"))).atZone(schoolZone).toInstant().toEpochMilli(),"考前${days}天 · ${e.name}","开始复习吧 · $body",e.target)}
        };return out.sortedBy {it.at}
    }
}

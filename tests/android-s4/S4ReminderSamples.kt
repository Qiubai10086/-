package io.github.qiubai10086.chazhi

import org.json.JSONArray
import org.json.JSONObject
import java.time.*
import java.time.format.DateTimeFormatter

/** Real calendar inputs, not prebuilt Notification objects or shortened lead/days settings. */
internal class S4ReminderSamples(val now:Long,val zone:ZoneId) {
    val at=(now/60000+3)*60000
    private val school=ReminderPlan.schoolZone
    private val schoolNow=Instant.ofEpochMilli(now).atZone(school)
    private val schoolTarget=Instant.ofEpochMilli(at).atZone(school)
    private val local=Instant.ofEpochMilli(now).atZone(zone)
    private val localTarget=Instant.ofEpochMilli(at).atZone(zone)
    private val clock=DateTimeFormatter.ofPattern("HH:mm")
    val account="s4-isolated-reminders"
    val config=JSONObject().put("connected",true).put("account",account).put("name","虚构同学")
        .put("defaults",JSONObject().put("xnm",schoolNow.year.toString()).put("xqm","3"))
        .put("schoolDate",schoolNow.toLocalDate().toString()).put("week",8).put("weekday",schoolNow.dayOfWeek.value)
        .put("minDate",schoolNow.toLocalDate().toString()).put("maxDate",schoolNow.toLocalDate().plusDays(30).toString())
        .put("buildings",JSONArray().put(JSONObject().put("value","s4-building").put("text","示例楼")))
    val rooms=JSONArray().put(JSONObject().put("code","s4-room-a").put("name","示例楼-A1203"))
        .put(JSONObject().put("code","s4-room-b").put("name","示例楼-C1204"))
    fun checkWindow(){
        require(local.toLocalTime()>=LocalTime.of(7,0)&&local.toLocalTime()<=LocalTime.of(22,50)){"请在本地07:00–22:50安排测试"}
        require(schoolTarget.toLocalTime()>=LocalTime.of(6,0)&&schoolTarget.toLocalTime()<=LocalTime.of(23,30)){"学校时区测试时间不在06:00–23:30"}
    }
    fun preferences():JSONObject {
        var p=ReminderPreferences.defaults()
        val changes=mapOf("classes" to false,"classChanges" to false,"tomorrow" to true,"tomorrowTime" to localTarget.format(clock),
            "examBefore" to true,"examDayBefore" to true,"examLead" to true,"examLeadMinutes" to 60,
            "examDayBeforeTime" to schoolTarget.format(clock),"examStudy" to true,"examStudyDays" to 7,"examStudyTime" to schoolTarget.format(clock),
            "examNew" to true,"examChanges" to false,"roomSummary" to false,"favorites" to rooms)
        for((key,value)in changes)p=ReminderPreferences.update(p,key,value)
        return p
    }
    fun timetable(empty:Boolean=false):JSONObject {
        val date=localTarget.toLocalDate().plusDays(1)
        val row=JSONObject().put("name","【虚构TOM】明日预告").put("teacher","虚构老师").put("location","示例楼-A1203")
            .put("weekday",date.dayOfWeek.value).put("periods",JSONArray().put(1).put(2)).put("weeks",JSONArray((1..20).toList()))
        return JSONObject().put("complete",true).put("courses",if(empty)JSONArray()else JSONArray().put(row)).put("extraCourses",JSONArray()).put("checkedAt",Instant.ofEpochMilli(now).toString())
    }
    private fun exam(id:String,start:ZonedDateTime)=JSONObject().put("name","【虚构$id】提醒核对").put("kind",id).put("location","示例楼-C1204")
        .put("time",start.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"))+"–"+start.plusMinutes(45).format(clock))
    fun exams(moved:Boolean=false,added:Boolean=false):JSONObject {
        val rows=JSONArray().put(exam("DAY",schoolTarget.toLocalDate().plusDays(1).atTime(8,0).atZone(school)))
            .put(exam("LEAD",schoolTarget.plusMinutes(60)))
            .put(exam("STUDY",schoolTarget.toLocalDate().plusDays(7).atTime(8,0).atZone(school)))
            .put(exam("MOVE",schoolTarget.plusMinutes(if(moved)61 else 60)))
            .put(exam("OUTSIDE",schoolTarget.plusDays(30)))
        if(added)rows.put(exam("NEW",schoolTarget.plusHours(3)))
        return JSONObject().put("complete",true).put("exams",rows).put("checkedAt",Instant.ofEpochMilli(now).toString())
    }
    fun day():JSONObject {
        val periods=JSONObject();for(n in 1..12)periods.put("$n",JSONObject().put("complete",true).put("rooms",rooms).put("checkedAt",Instant.ofEpochMilli(now).toString()))
        return JSONObject().put("complete",true).put("fullDay",true).put("periods",periods).put("completedAt",Instant.ofEpochMilli(now).toString())
    }
}

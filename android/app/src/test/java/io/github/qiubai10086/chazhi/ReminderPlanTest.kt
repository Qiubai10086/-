package io.github.qiubai10086.chazhi
import org.json.JSONObject
import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Test
import java.time.*

class ReminderPlanTest {
 private val zone=ZoneId.of("Asia/Shanghai")
 private fun ms(s:String)=LocalDateTime.parse(s).atZone(zone).toInstant().toEpochMilli()
 private val now=ms("2026-11-09T06:00:00")
 private fun course(name:String="虚构课程",period:Int=1,location:String="本部知行楼-A1203-智慧教室")=JSONObject().put("name",name).put("teacher","").put("weekday",1).put("periods",JSONArray().put(period).put(period+1)).put("weeks",JSONArray((1..20).toList())).put("location",location)
 private fun tt(rows:JSONArray=JSONArray().put(course()))=JSONObject().put("config",JSONObject().put("schoolDate","2026-11-09").put("week",10).put("weekday",1)).put("data",JSONObject().put("courses",rows))
 private fun ex(time:String="2026-11-10 09:00–10:30")=JSONObject().put("data",JSONObject().put("exams",JSONArray().put(JSONObject().put("name","虚构考试").put("time",time).put("location","知行C12345").put("kind","期末"))))
 @Test fun leadTimesUseSchoolClockAndCompleteRoom() {val events=ReminderPlan.fixed(ReminderPreferences.defaults(),tt(),ex(),now,zone);val first=events.first{it.channel=="class"};assertEquals(ms("2026-11-09T07:45:00"),first.at);assertTrue(first.body.contains("本部知行楼-A1203-智慧教室"));assertTrue(events.any{it.key.startsWith("exam-day")&&it.at==ms("2026-11-09T20:00:00")});assertTrue(events.any{it.key.startsWith("exam-lead")&&it.at==ms("2026-11-10T08:00:00")});assertTrue(events.filter{it.channel=="exam"}.all{it.body.contains("学生证")})}
 @Test fun windowIsExclusiveNowInclusiveFourteenDays() {assertFalse(ReminderPlan.inWindow(now,now));assertTrue(ReminderPlan.inWindow(now+14*86400000L,now));assertFalse(ReminderPlan.inWindow(now+14*86400000L+1,now));assertTrue(ReminderPlan.fixed(ReminderPreferences.defaults(),tt(),ex(),now,zone).all{ReminderPlan.inWindow(it.at,now)})}
 @Test fun onlyFirstClassPerDateAndNoEmptyTomorrowMessage() {val rows=JSONArray().put(course()).put(course("第二门",3));val p=ReminderPreferences.defaults().put("firstOnly",true).put("tomorrow",true);val events=ReminderPlan.fixed(p,tt(rows),null,now,zone);assertEquals(2,events.count{it.channel=="class"});assertTrue(events.filter{it.channel=="class"}.all{it.title.contains("虚构课程")});assertTrue(ReminderPlan.fixed(p,tt(JSONArray()),null,now,zone).isEmpty());assertEquals(ms("2026-11-15T21:00:00"),events.first{it.channel=="tomorrow"}.at)}
 @Test fun quietChangesWaitUntilSevenButFixedRemindersAreNotDelayed() {assertEquals(ms("2026-11-10T07:00:00"),ReminderPlan.quietDelivery(ms("2026-11-09T23:00:00"),zone));assertEquals(ms("2026-11-09T07:00:00"),ReminderPlan.quietDelivery(ms("2026-11-09T06:59:59"),zone));assertEquals(ms("2026-11-09T07:00:01"),ReminderPlan.quietDelivery(ms("2026-11-09T07:00:00"),zone));val p=ReminderPreferences.defaults().put("classLead",30);assertEquals(ms("2026-11-09T07:30:00"),ReminderPlan.fixed(p,tt(),null,now,zone).first().at)}
 @Test fun changesIncludeNewCancelledTimeAndFullRoomButIgnoreOutsideWindow() {val before=ReminderPlan.courses(tt(),now);val next=ReminderPlan.courses(tt(JSONArray().put(course(location="本部知行楼-C9999"))),now);assertTrue(ReminderPlan.changes(before,next,now).all{it.contains("本部知行楼-C9999")});assertEquals(2,ReminderPlan.changes(before,emptyList(),now).size);assertEquals(2,ReminderPlan.changes(emptyList(),next,now).size);assertTrue(ReminderPlan.changes(before,before,now).isEmpty());assertTrue(ReminderPlan.changes(listOf(before.first().copy(at=now-1)),emptyList(),now).isEmpty())}
 @Test fun unknownExamTimesAreNotGuessedAndSettingsRemainSeparate() {assertTrue(ReminderPlan.exams(ex("待公布"),now).isEmpty());val p=ReminderPreferences.defaults().put("classes",false).put("examLead",false).put("examDayBefore",false).put("examStudy",true);val events=ReminderPlan.fixed(p,tt(),ex("2026-11-17 10:00–11:30"),now,zone);assertEquals(1,events.size);assertTrue(events.single().key.startsWith("exam-study"));assertEquals(ms("2026-11-10T20:00:00"),events.single().at)}
 @Test fun selectedClocksAreNotQuietDelayedAndExamLeadMayBeBeforeSix() {
  val p=ReminderPreferences.defaults().put("classes",false).put("examDayBeforeTime","23:30").put("examLeadMinutes",180).put("examStudy",true).put("examStudyDays",1).put("examStudyTime","06:00")
  val events=ReminderPlan.fixed(p,null,ex("2026-11-10 08:00–09:30"),ms("2026-11-08T21:00:00"),zone)
  assertEquals(ms("2026-11-09T23:30:00"),events.single{it.key.startsWith("exam-day")}.at)
  assertEquals(ms("2026-11-09T06:00:00"),events.single{it.key.startsWith("exam-study")}.at)
  assertEquals(ms("2026-11-10T05:00:00"),events.single{it.key.startsWith("exam-lead")}.at)
  assertEquals(ms("2026-11-10T07:00:00"),ReminderPlan.quietDelivery(ms("2026-11-09T23:30:00"),zone))
 }
 @Test fun everyStudyDayChoiceAndClockProducesTheChosenAlarm() {
  val date=LocalDate.of(2026,11,24)
  for(days in listOf(1,3,5,7,14))for(clock in listOf("06:00","20:00","23:30")){
   val p=ReminderPreferences.defaults().put("examBefore",false).put("examStudy",true).put("examStudyDays",days).put("examStudyTime",clock)
   val at=date.minusDays(days.toLong()).atTime(LocalTime.parse(clock)).atZone(zone).toInstant().toEpochMilli()
   val events=ReminderPlan.fixed(p,null,ex("2026-11-24 08:00–09:30"),at-86400000L,zone)
   assertEquals(at,events.single().at);assertTrue(events.single().title.contains("考前${days}天"))
  }
 }
 @Test fun tomorrowPreviewUsesItsSelectedClockAndMasterOffStopsBothExamChildren() {
  val p=ReminderPreferences.defaults().put("classes",false).put("tomorrow",true).put("tomorrowTime","23:30").put("examBefore",false)
  val events=ReminderPlan.fixed(p,tt(),ex(),now,zone)
  assertTrue(events.all{it.channel=="tomorrow"});assertEquals(ms("2026-11-15T23:30:00"),events.first().at)
  assertTrue(ReminderPlan.fixed(p,tt(JSONArray()),null,now,zone).isEmpty())
 }
 @Test fun firstLoginSemesterAndAccountSwitchSuppressBothKinds() {val current=JSONObject().put("term","2026|3").put("generation",2);assertFalse(ReminderPlan.compareAllowed(null,current));assertFalse(ReminderPlan.compareAllowed(JSONObject().put("term","2026|12").put("generation",2),current));assertFalse(ReminderPlan.compareAllowed(JSONObject().put("term","2026|3").put("generation",1),current));assertTrue(ReminderPlan.compareAllowed(current,current))}
 @Test fun unfinishedOrInvalidExamClocksStayUnpublished() {for(t in listOf("2026-11-10 09:00–","2026-11-10 23:00–01:00","2026-11-10 25:00","2026-11-10 09:00,11:00"))assertTrue(t,ReminderPlan.exams(ex(t),now).isEmpty());assertEquals(1,ReminderPlan.exams(ex("2026年11月10日（周二）09:00—10:30"),now).size)}
 @Test fun twoLessonsOfTheSameCourseOnOneDayHaveDistinctAlarmIdentities() {val rows=JSONArray().put(course(period=1)).put(course(period=5));val p=ReminderPreferences.defaults();val events=ReminderPlan.fixed(p,tt(rows),null,now,zone).filter{it.channel=="class"};assertEquals(4,events.size);assertEquals(events.size,events.map{it.key}.distinct().size)}
 @Test fun movingAnExamBeyondTheWindowIsAChangeNotCancellation() {val row=ReminderPlan.exams(ex(),now).single();val later=row.copy(at=now+20*86400000L,detail="改期后的完整时间");val changes=ReminderPlan.changes(listOf(row),listOf(later),now);assertEquals(1,changes.size);assertTrue(changes.single().startsWith("变动"));assertTrue(changes.single().contains("改期后的完整时间"))}
}

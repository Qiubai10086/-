package io.github.qiubai10086.chazhi

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class GradePollingTest {
    private val zone=ZoneId.of("Asia/Shanghai")
    private fun at(value:String)=Instant.parse(value)
    private fun current()=GradeTerm("2026","3")
    private fun row(name:String,score:String?=null)=JSONObject().put("name",name).put("score",score?:JSONObject.NULL)
    private fun exam(vararg rows:JSONObject)=JSONObject().put("complete",true).put("exams",JSONArray(rows.toList()))
    private fun scores(vararg rows:JSONObject)=JSONObject().put("year","2026").put("term","3").put("rows",JSONArray(rows.toList()))

    @Test fun pollingOnlyBetweenEightAndTenAndAtLeastThreeHoursAfterAttempt(){
        val eight=at("2027-01-06T00:00:00Z")
        assertFalse(GradePolling.due(0,eight.minusMillis(1),zone,rosterIssued=false))
        assertTrue(GradePolling.due(0,eight,zone,rosterIssued=false))
        assertFalse(GradePolling.due(eight.toEpochMilli(),eight.plusSeconds(10799),zone,rosterIssued=false))
        assertTrue(GradePolling.due(eight.toEpochMilli(),eight.plusSeconds(10800),zone,rosterIssued=false))
        assertFalse(GradePolling.due(0,at("2027-01-06T14:00:00Z"),zone,rosterIssued=false))
    }
    @Test fun examEndAndRosterCoverageUseDistinctConditions(){
        val a=row("虚构甲").put("time","2027-01-06 09:00–11:00")
        val b=row("虚构乙").put("time","2027-01-06 12:00–13:00")
        val schedule=exam(a,b)
        val after=at("2027-01-06T05:00:00Z")
        val start=LocalDate.parse("2026-09-07")
        assertFalse(GradePolling.ended(schedule,after.minusMillis(1),start))
        assertTrue(GradePolling.ended(schedule,after,start))
        assertFalse(GradePolling.ended(exam(a,row("未公布")),after,start))
        val aSelected=row("虚构甲").put("code","A")
        val bSelected=row("虚构乙").put("code","B")
        val gradeCourses=JSONArray(listOf(aSelected,aSelected,bSelected,row("实训"),row("作废")))
        val timetable=JSONObject().put("complete",true).put("gradeCourses",gradeCourses)
        val aScore=row("测试改名","80").put("code","A")
        val bScore=row("虚构乙","合格")
        val issued=scores(aScore,bScore,row("实训","90")).put("voidedCourses",JSONArray(listOf(row("作废"))))
        assertFalse(GradePolling.allIssued(null,issued))
        assertFalse(GradePolling.allIssued(timetable,scores(aScore,bScore)))
        assertTrue(GradePolling.allIssued(timetable,issued))
        assertTrue(GradePolling.allIssued(timetable,issued.put("rows",JSONArray(listOf(aScore,bScore,row("实训","90"),row("课表外","90"))))))
        assertFalse(GradePolling.allIssued(timetable,scores(aScore,row("虚构乙","80").put("code","OTHER"),row("实训","90"))))
    }
    @Test fun schoolTimePrecisionAndTermEndRemainExplicit(){
        val fixture=JSONObject().put("kcmc","虚构").put("cj","90").put("cjbdsj","2027-01-06 09:07:01").put("tjsj","2027-01-07 11:00:00")
        assertEquals("2027-01-06 09:07",GradePolling.parse(fixture)?.optString("enteredAt"))
        assertEquals("2027-01-07",GradePolling.entryTime("2027-01-07"))
        assertNull(GradePolling.entryTime("2027-02-30 00:00"))
        val config=JSONObject().put("maxDate","2027-01-24")
        assertTrue(GradePolling.inTerm(config,current(),LocalDate.parse("2027-01-24")))
        assertFalse(GradePolling.inTerm(config,current(),LocalDate.parse("2027-01-25")))
        assertTrue(GradePolling.inTerm(JSONObject(),current(),LocalDate.parse("2027-03-07")))
        assertFalse(GradePolling.inTerm(JSONObject(),current(),LocalDate.parse("2027-03-08")))
    }
    @Test fun gradeWorkerGetsACalendarFallbackWhenSchoolOmitsOnlyTheEndDate(){
        val schoolPage="""<script>var dqzc=parseInt("18");var dqxq=parseInt("1");var range="ZXRQ=2027-01-04";</script>
            <form id="searchForm"><input name="fwzt" value="1"><input name="xnm" value="2026"><input name="xqm" value="3"></form>"""
        val wire=object:SchoolWire {
            override fun request(method:String,url:String,fields:Map<String,String>?,headers:Map<String,String>)=
                SchoolReply(200,url,schoolPage)
        }
        val regular=BackgroundSchoolClient(wire)
        assertThrows(BackgroundSchoolFailure::class.java){regular.validateSession()}
        val config=BackgroundSchoolClient(wire,allowMissingEnd=true).validateSession()
        assertFalse(config.has("maxDate"))
        assertEquals(current(),GradePolling.current(config))
        assertTrue(GradePolling.inTerm(config,current(),LocalDate.parse("2027-03-07")))
        assertFalse(GradePolling.inTerm(config,current(),LocalDate.parse("2027-03-08")))
    }
    @Test fun completeRosterKeepsOneAttemptPerLocalDayAndStillFindsNewExtracurricularGrade(){
        val last=at("2027-01-06T13:00:00Z")
        assertFalse(GradePolling.due(last.toEpochMilli(),last.plusSeconds(1800),zone,rosterIssued=true))
        assertFalse(GradePolling.due(last.toEpochMilli(),at("2027-01-06T23:59:59Z"),zone,rosterIssued=true))
        val next=at("2027-01-07T00:00:00Z")
        assertTrue(GradePolling.due(last.toEpochMilli(),next,zone,rosterIssued=true))
        assertFalse(GradePolling.due(next.toEpochMilli(),at("2027-01-07T13:30:00Z"),zone,rosterIssued=true))
        val term=current()
        val previous=GradePolling.withTerm(null,term,scores(row("甲","80")),last,false)
        val record=GradePolling.withTerm(previous,term,scores(row("甲","80"),row("课表外","90")),next,true)
        assertEquals(1,GradePolling.freshCount(record,term))
    }
    @Test fun percentageOverridesLabelAndEachNewCourseIsCountedOnce(){
        val result=GradePolling.parse(JSONObject().put("kcmc","虚构分数").put("cj","合格").put("bfzcj","59"))!!
        assertTrue(result.getBoolean("failed"))
        val now=at("2027-01-06T05:00:00Z")
        val term=current()
        val first=GradePolling.withTerm(null,term,scores(row("甲"),row("乙","优")),now,false)
        assertEquals(0,GradePolling.freshCount(first,term))
        val entered=scores(row("甲","70"),row("乙","优"),row("甲","70"))
        val next=GradePolling.withTerm(first,term,entered,now.plusSeconds(10800),true)
        assertEquals(1,GradePolling.freshCount(next,term))
        val same=GradePolling.withTerm(next,term,entered,now.plusSeconds(21600),true)
        assertEquals(0,GradePolling.freshCount(same,term))
    }
    @Test fun verifiedCalendarKeepsTheSameMakeupWindowAcrossTermChange(){
        val config=JSONObject().put("defaults",JSONObject().put("xnm","2026").put("xqm","3"))
        assertNull(GradePolling.makeupWindow(config,current(),LocalDate.parse("2027-02-14")))
        val window=GradePolling.makeupWindow(config,current(),LocalDate.parse("2027-02-15"))!!
        assertEquals(LocalDate.parse("2027-03-08"),window.opening)
        val nextConfig=JSONObject().put("defaults",JSONObject().put("xnm","2026").put("xqm","12"))
        assertEquals(window,GradePolling.makeupWindow(nextConfig,window.next,LocalDate.parse("2027-03-08")))
        val match=row("虚构课程").put("code","A").put("time","2027-03-04 13:00-15:00")
        val failures=listOf(row("旧课名").put("code","A").put("failed",true))
        val matches=GradePolling.matchMakeups(window,failures,exam(match),exam(match,row("其他").put("time",match.getString("time"))))
        assertEquals(1,matches.size)
        assertTrue(matches.single().getBoolean("makeup"))
        assertTrue(GradePolling.newMakeups(null,matches,exam(match)).isEmpty())
        assertEquals(1,GradePolling.newMakeups(null,matches,exam()).size)
    }
}

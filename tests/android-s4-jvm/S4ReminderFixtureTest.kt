package io.github.qiubai10086.chazhi

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.nio.file.Files
import java.io.File
import java.security.MessageDigest
import java.time.*

class S4ReminderFixtureTest {
    private val zone=ZoneId.of("Asia/Tokyo")
    private val now=LocalDateTime.parse("2026-11-14T14:00:12").atZone(zone).toInstant().toEpochMilli()
    private fun hash(file:File)=MessageDigest.getInstance("SHA-256").digest(file.readBytes()).toList()
    @Test fun fixtureEnterWriteAndClearKeepRealPreferencesCacheAndFavoritesByteIdentical(){
        val parent=Files.createTempDirectory(File(System.getProperty("chazhi.root"),".local/tmp").toPath(),"d4-jvm-").toFile()
        try{
            val real=mapOf("reminders/real.prefs.json" to "{\"schema\":1,\"examLead\":false}","cache/results.json" to "{\"cached\":true}","web/favorites.json" to "[{\"code\":\"fictional-existing\"}]").map{(path,value)->File(parent,path).apply{parentFile.mkdirs();writeText(value)}}
            val before=real.map(::hash);val fixture=S4FixtureStorage(parent);fixture.enter()
            assertTrue(fixture.noBackup.canonicalPath.startsWith(fixture.root.canonicalPath+File.separator))
            for(root in listOf(fixture.noBackup,fixture.files,fixture.cache))File(root,"reminders/fake.prefs.json").apply{parentFile.mkdirs();writeText(S4ReminderSamples(now,zone).preferences().toString())}
            assertEquals(before,real.map(::hash));fixture.clear();assertFalse(fixture.root.exists());assertEquals(before,real.map(::hash));fixture.clear();assertEquals(before,real.map(::hash))
        }finally{parent.deleteRecursively()}
    }
    @Test fun commonTargetUsesRealDefaultsAndBothTimezones(){
        val s=S4ReminderSamples(now,zone);s.checkWindow();val p=s.preferences()
        assertEquals(60,p.getInt("examLeadMinutes"));assertEquals(7,p.getInt("examStudyDays"));assertEquals(0L,s.at%60000)
        assertTrue(s.at-now in 120000..180000)
        val events=ReminderPlan.fixed(p,JSONObject().put("config",s.config).put("data",s.timetable()),JSONObject().put("data",s.exams()),now,zone)
        assertEquals(1,events.count{it.channel=="tomorrow"&&it.at==s.at})
        for(id in listOf("DAY","LEAD","STUDY","MOVE"))assertEquals(id,1,events.count{it.key.contains("虚构$id")&&it.at==s.at})
        assertFalse(events.any{it.key.contains("OUTSIDE")});assertTrue(events.all{ReminderPlan.inWindow(it.at,now)})
    }
    @Test fun noClassesMeansNoTomorrowAlarm(){val s=S4ReminderSamples(now,zone);assertTrue(ReminderPlan.fixed(s.preferences(),JSONObject().put("config",s.config).put("data",s.timetable(true)),null,now,zone).none{it.channel=="tomorrow"})}
    @Test fun moveChangesTheSameIdentityByOneMinute(){
        val s=S4ReminderSamples(now,zone)
        fun event(moved:Boolean)=ReminderPlan.fixed(s.preferences(),null,JSONObject().put("data",s.exams(moved)),now,zone).single{it.key.startsWith("exam-lead")&&it.key.contains("虚构MOVE")}
        val old=event(false);val next=event(true);assertEquals(old.key,next.key);assertEquals(s.at,old.at);assertEquals(s.at+60000,next.at)
    }
    @Test fun newExamBaselineAndRefreshUseProductionChangesAndIndependentChannel(){
        val s=S4ReminderSamples(now,zone);val p=s.preferences()
        fun snapshot(added:Boolean)=JSONObject().put("data",s.exams(added=added)).put("term","test-term").put("generation",1)
        assertTrue(ReminderChanges.collect("exams",null,snapshot(false),p,now).isEmpty())
        val changes=ReminderChanges.collect("exams",snapshot(false),snapshot(true),p,now);assertEquals(1,changes.size);assertEquals("examNew",changes.single().kind)
        val pending=ReminderChanges.stage(JSONObject(),changes,now,zone);assertTrue(ReminderChanges.events(pending,p,now).isEmpty())
        val events=ReminderChanges.events(ReminderChanges.ready(pending),p,now);assertEquals("exam-new",events.single().channel);assertEquals(now+1000,events.single().at)
        assertTrue(ReminderChanges.collect("exams",snapshot(true),snapshot(true),p,now).isEmpty())
    }
    @Test fun turningOffLeadRemovesMoveWithoutChangingSamples(){val s=S4ReminderSamples(now,zone);val p=ReminderPreferences.update(s.preferences(),"examLead",false);assertTrue(ReminderPlan.fixed(p,null,JSONObject().put("data",s.exams(true)),now,zone).none{it.key.startsWith("exam-lead")})}
    @Test fun windowGuardDoesNotChangeOrBypassTheSystemClock(){
        for(time in listOf("2026-11-14T06:00:00","2026-11-14T23:00:00"))try{S4ReminderSamples(LocalDateTime.parse(time).atZone(zone).toInstant().toEpochMilli(),zone).checkWindow();fail("night test allowed")}catch(_:IllegalArgumentException){}
    }
}

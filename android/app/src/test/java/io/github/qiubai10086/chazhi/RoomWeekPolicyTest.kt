package io.github.qiubai10086.chazhi

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class RoomWeekPolicyTest {
    private val now=Instant.parse("2026-11-25T00:00:00Z").toEpochMilli()
    private fun batch(at:Long,periods:IntRange):JSONObject {
        val stamp=Instant.ofEpochMilli(at).toString()
        val values=JSONObject()
        for(period in periods)values.put(period.toString(),JSONObject().put("complete",true).put("rooms",JSONArray()).put("checkedAt",stamp))
        return JSONObject().put("complete",true).put("fullDay",periods.count()==12).put("periods",values).put("completedAt",stamp)
    }
    @Test fun schedulingUses0730InDeviceTime() {
        val zone=ZoneId.of("Asia/Tokyo")
        assertEquals(Instant.parse("2026-11-24T22:30:00Z").toEpochMilli(),RoomWeekPolicy.nextRun(Instant.parse("2026-11-24T22:29:00Z").toEpochMilli(),zone))
        assertEquals(Instant.parse("2026-11-25T22:30:00Z").toEpochMilli(),RoomWeekPolicy.nextRun(now,zone))
    }
    @Test fun weekExcludesTodayHonoursTermEndAndSkipsFreshCompleteDays() {
        val today=LocalDate.parse("2026-11-25")
        val snapshots=mapOf("2026-11-23" to batch(now-1000,1..12),"2026-11-24" to batch(now-86_400_000,1..12),"2026-11-26" to batch(now,1..2))
        assertEquals(listOf("2026-11-24","2026-11-26","2026-11-27"),RoomWeekPolicy.due(today,LocalDate.parse("2026-11-27"),now,snapshots::get))
        assertEquals(listOf("2026-11-24","2026-11-26","2026-11-27","2026-11-28","2026-11-29"),
            RoomWeekPolicy.due(today,LocalDate.parse("2026-12-02"),now,snapshots::get))
    }
    @Test fun partialDayStagesCombineWithoutOverwritingNewerPeriods() {
        val first=batch(now,1..2)
        val final=RoomWeekPolicy.merge(first,batch(now-1000,1..12))
        assertTrue(final.getBoolean("fullDay"))
        assertTrue(RoomWeekPolicy.fresh(final,now))
        assertEquals(Instant.ofEpochMilli(now).toString(),final.getJSONObject("periods").getJSONObject("1").getString("checkedAt"))
        assertEquals(12,final.getJSONObject("periods").length())
        assertFalse(RoomWeekPolicy.fresh(final,now+86_400_000))
    }
}

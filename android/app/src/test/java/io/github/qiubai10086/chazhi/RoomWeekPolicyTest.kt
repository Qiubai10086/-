package io.github.qiubai10086.chazhi

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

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

    @Test fun interruptionKeepsCompleteDaysAndOnlyResumesMissingDates() {
        val first = "2026-11-23"
        val second = "2026-11-24"
        val today = LocalDate.parse("2026-11-25")
        val last = LocalDate.parse(second)
        val school = JSONObject().put("maxDate", second)
        val cache = mutableMapOf<String, JSONObject>()
        val queried = mutableListOf<String>()
        var stopped = false
        fun refill(stopDuringSecond: Boolean): Int {
            val dates = RoomWeekPolicy.due(today, last, now, cache::get)
            return RoomWeekPolicy.refill(dates, { stopped }, { RoomWeekPolicy.fresh(cache[it], now) }, { school },
                query = { _, date ->
                    queried.add(date)
                    if (stopDuringSecond && date == second) stopped = true
                    batch(now, 1..12)
                },
                store = { date, day -> cache[date] = day; true })
        }

        assertEquals(1, refill(stopDuringSecond = true))
        assertEquals(setOf(first), cache.keys)
        assertEquals(listOf(first, second), queried)
        stopped = false
        queried.clear()
        assertEquals(1, refill(stopDuringSecond = false))
        assertEquals(listOf(second), queried)
        assertEquals(setOf(first, second), cache.keys)
    }

    @Test fun captchaOrWrongPasswordAbandonsRunWithoutRetryOrCacheWrites() {
        val date = "2026-11-23"
        val old = batch(now - 86_400_000, 1..12)
        val cache = mutableMapOf(date to old)
        for (reason in listOf("CAPTCHA_REQUIRED", "PASSWORD_INVALID")) {
            var attempts = 0
            val failure = assertThrows(BackgroundSchoolFailure::class.java) {
                RoomWeekPolicy.refill(listOf(date), { false }, { RoomWeekPolicy.fresh(cache[it], now) },
                    authenticate = { attempts++; throw BackgroundSchoolFailure("AUTH_REQUIRED", "test", reason) },
                    query = { _, _ -> error("A failed login must never start a classroom query") },
                    store = { key, day -> cache[key] = day; true })
            }
            assertEquals(reason, failure.reason)
            assertEquals(1, attempts)
            assertSame(old, cache[date])
        }
    }

    @Test fun concurrentDayReadsAllPeriodsWithAtMostThreeRequestsInFlight() {
        val date = "2026-11-25"
        val config = JSONObject().put("schoolDate", date).put("minDate", date).put("maxDate", date)
            .put("week", 9).put("weekday", 3).put("defaults", JSONObject())
            .put("buildings", JSONArray().put(JSONObject().put("value", "demo")))
        val active = AtomicInteger()
        val peak = AtomicInteger()
        val calls = AtomicInteger()
        val firstThree = CountDownLatch(3)
        val wire = object : SchoolWire {
            override fun request(method: String, url: String, fields: Map<String, String>?, headers: Map<String, String>): SchoolReply {
                calls.incrementAndGet()
                peak.accumulateAndGet(active.incrementAndGet(), ::maxOf)
                try {
                    firstThree.countDown()
                    assertTrue(firstThree.await(5, TimeUnit.SECONDS))
                    return SchoolReply(200, url, """{"currentPage":1,"totalPage":0,"totalResult":0,"items":[]}""", "application/json")
                } finally {
                    active.decrementAndGet()
                }
            }
        }
        val executor = Executors.newFixedThreadPool(3)
        try {
            val day = BackgroundSchoolClient(wire, now = { now }).day(config, "demo", date, executor = executor)
            assertTrue(RoomSummary.complete(day))
            assertEquals(12, calls.get())
            assertEquals(3, peak.get())
        } finally {
            executor.shutdownNow()
        }
    }
}

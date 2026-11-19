package io.github.qiubai10086.chazhi

import org.junit.Assert.*
import org.junit.Test
import org.json.JSONArray
import org.json.JSONObject

class BackgroundPolicyTest {
    private val zone=java.time.ZoneId.of("Asia/Shanghai")
    private fun time(value:String)=java.time.LocalDateTime.parse("2026-11-"+value).atZone(zone).toInstant().toEpochMilli()

    @Test fun versionUpgradeAndGuideCompletionIgnoreOldRuns() {
        val plan=time("19T08:13")
        val oldRun=time("19T11:34")
        val upgrade=time("19T20:00")
        val confirmed=time("19T20:01")
        assertEquals(0,BackgroundPolicy.missedRuns(plan,confirmed,upgrade,oldRun,confirmed,zone))
        // An existing 'configured' flag from 1.0.4 can lack a confirmation timestamp.
        assertEquals(0,BackgroundPolicy.missedRuns(plan,0,upgrade,oldRun,confirmed,zone))
        // An earlier confirmation cannot make pre-upgrade hours count.
        assertEquals(0,BackgroundPolicy.missedRuns(plan,time("19T12:00"),upgrade,oldRun,confirmed,zone))
    }

    @Test fun countsOnlyCompleteWholeHoursInWindowAndWorkerStartsResetTheCount() {
        val configured=time("18T21:15")
        assertEquals(0,BackgroundPolicy.missedRuns(configured,0,0,0,time("19T07:59"),zone))
        assertEquals(2,BackgroundPolicy.missedRuns(configured,0,0,0,time("19T09:59"),zone))
        assertEquals(3,BackgroundPolicy.missedRuns(configured,0,0,0,time("19T10:00"),zone))
        assertEquals(0,BackgroundPolicy.missedRuns(configured,0,0,time("19T09:02"),time("19T10:00"),zone))
        assertEquals(1,BackgroundPolicy.missedRuns(configured,0,0,time("19T20:40"),time("20T07:59"),zone))
    }

    @Test fun sharesAnInFlightDateAcrossCallersWithoutMixingBuildings() {
        val (first,isOwner)=RoomDayRequests.claim("sample","A","2026-11-19")
        val (second,joinedOwner)=RoomDayRequests.claim("sample","A","2026-11-19")
        val (other,otherOwner)=RoomDayRequests.claim("sample","B","2026-11-19")
        assertTrue(isOwner)
        assertFalse(joinedOwner)
        assertTrue(otherOwner)
        assertEquals(first,second)
        val full=org.json.JSONObject().put("fullDay",true)
        RoomDayRequests.finish("sample","A","2026-11-19",first.id,full)
        RoomDayRequests.finish("sample","B","2026-11-19",other.id,null)
        assertEquals(full,second.result.getNow(null))
        assertTrue(other.result.isDone)
    }
    @Test fun timetableIsAttemptedAtMostOnceInSixHours() {val t=100000L;assertTrue(BackgroundPolicy.timetableDue(0,t));assertFalse(BackgroundPolicy.timetableDue(t,t+6*3600000L-1));assertTrue(BackgroundPolicy.timetableDue(t,t+6*3600000L));assertFalse(BackgroundPolicy.timetableDue(t,t-1))}
    @Test fun foregroundAndBackgroundShareFourRequestSlots() {
        val active=java.util.concurrent.atomic.AtomicInteger();val maximum=java.util.concurrent.atomic.AtomicInteger()
        val pool=java.util.concurrent.Executors.newFixedThreadPool(8)
        try { (1..12).map { pool.submit { SchoolTransport.bounded {
            val n=active.incrementAndGet();maximum.accumulateAndGet(n,Math::max);Thread.sleep(10);active.decrementAndGet()
        } } }.forEach { it.get() };assertEquals(4,maximum.get()) } finally { pool.shutdownNow() }
    }
    private val record=VaultRecord("synthetic","v","j",1000,1000)
    @Test fun localTimeBoundaries() {
        for(hour in listOf(0,6,22,23))assertFalse(BackgroundPolicy.allowed(record,2000,hour))
        for(hour in listOf(7,8,21))assertTrue(BackgroundPolicy.allowed(record,2000,hour))
    }
    @Test fun onlyRememberedEnabledValidSevenDayRecordRuns() {
        assertTrue(BackgroundPolicy.allowed(record,1000+VaultRecord.SEVEN_DAYS-1,12))
        assertFalse(BackgroundPolicy.allowed(record,1000+VaultRecord.SEVEN_DAYS,12))
        assertFalse(BackgroundPolicy.allowed(record,999,12))
        assertFalse(BackgroundPolicy.allowed(record.copy(invalid=true),2000,12))
        assertFalse(BackgroundPolicy.allowed(record.copy(autoLoginEnabled=false),2000,12))
    }
    @Test fun dayMasksAndLimitsMatchJs() {
        val config=JSONObject().put("defaults",JSONObject().put("xnm","2026")).put("schoolDate","2026-10-26").put("minDate","2026-10-26").put("maxDate","2026-11-01").put("week",8).put("weekday",1).put("buildings",JSONArray().put(JSONObject().put("value","11")))
        assertEquals(mapOf("xnm" to "2026","lh" to "11","zcd" to "128","xqj" to "2","jcd" to "2048"),BackgroundSchoolClient.conditions(config,"11","2026-10-27",12))
        for(date in listOf("2026-10-25","2026-02-30"))try { BackgroundSchoolClient.conditions(config,"11",date,1);fail("invalid date accepted") } catch(_:BackgroundSchoolFailure){}
    }
    @Test fun twelvePeriodsOutputMatchesNativeApiShape() {
        val calls=mutableListOf<Map<String,String>>()
        val wire=object: SchoolWire { override fun request(method:String,url:String,fields:Map<String,String>?,headers:Map<String,String>):SchoolReply { calls.add(fields!!);return SchoolReply(200,url,"{\"items\":[],\"currentPage\":1,\"totalPage\":0,\"totalResult\":0}","application/json") } }
        val config=JSONObject().put("defaults",JSONObject().put("xnm","2026")).put("schoolDate","2026-10-26").put("minDate","2026-10-26").put("maxDate","2026-10-26").put("week",8).put("weekday",1).put("buildings",JSONArray().put(JSONObject().put("value","11")))
        val result=BackgroundSchoolClient(wire,now={1000},pause={}).day(config,"11","2026-10-26")
        assertTrue(result.getBoolean("complete"));assertTrue(result.getBoolean("fullDay"));assertEquals(12,result.getJSONObject("periods").length())
        assertEquals((1..12).map { (1 shl (it-1)).toString() },calls.map { it["jcd"] });assertEquals(12,result.getJSONArray("queriedPeriods").length())
    }
}

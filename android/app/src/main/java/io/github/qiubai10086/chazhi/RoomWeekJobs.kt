package io.github.qiubai10086.chazhi

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

internal object RoomWeekPolicy {
    private const val DAY_MS = 86_400_000L
    fun monday(day: LocalDate): LocalDate = day.minusDays((day.dayOfWeek.value - 1).toLong())
    fun nextRun(now: Long, zone: ZoneId): Long {
        val local = Instant.ofEpochMilli(now).atZone(zone)
        val morning = local.toLocalDate().atTime(7, 30).atZone(zone)
        return (if (morning.isAfter(local)) morning else morning.plusDays(1)).toInstant().toEpochMilli()
    }
    fun due(today: LocalDate, last: LocalDate, now: Long, snapshot: (String) -> JSONObject?): List<String> =
        (0..6).map { monday(today).plusDays(it.toLong()) }
            .filter { it != today && it <= last && !fresh(snapshot(it.toString()), now) }
            .map(LocalDate::toString)

    fun fresh(day: JSONObject?, now: Long): Boolean {
        if (day == null || !RoomSummary.complete(day)) return false
        return (1..12).all { period ->
            val time = millis(day.getJSONObject("periods").getJSONObject(period.toString()).optString("checkedAt"))
            time != null && time <= now && now - time < DAY_MS
        }
    }
    private fun millis(stamp: String): Long? = runCatching { Instant.parse(stamp).toEpochMilli() }.getOrNull()

    fun refill(
        dates: List<String>,
        stopped: () -> Boolean,
        alreadyFresh: (String) -> Boolean,
        authenticate: () -> JSONObject,
        query: (JSONObject, String) -> JSONObject?,
        store: (String, JSONObject) -> Boolean,
    ): Int {
        if (dates.isEmpty() || stopped()) return 0
        val school = authenticate()
        val last = LocalDate.parse(school.getString("maxDate"))
        var saved = 0
        for (date in dates) {
            if (stopped()) break
            if (LocalDate.parse(date) > last || alreadyFresh(date)) continue
            val day = try { query(school, date) } catch (error: BackgroundSchoolFailure) {
                if (error.reason == "PASSWORD_INVALID" || error.reason == "CAPTCHA_REQUIRED" ||
                    error.code in listOf("AUTH_REQUIRED", "AUTH_EXPIRED", "CAPTCHA_REQUIRED", "CANCELLED")) throw error
                continue // A failed date keeps its older snapshot.
            } ?: continue
            if (stopped()) break
            if (RoomSummary.complete(day) && store(date, day)) saved++
        }
        return saved
    }

    fun merge(previous: JSONObject?, next: JSONObject): JSONObject {
        val periods = JSONObject(previous?.optJSONObject("periods")?.toString() ?: "{}")
        val newer = next.getJSONObject("periods")
        for (number in newer.keys()) {
            val entry = newer.getJSONObject(number)
            if (!entry.optBoolean("complete") || entry.optJSONArray("rooms") == null) continue
            val stamp = millis(entry.optString("checkedAt")) ?: continue
            val old = millis(periods.optJSONObject(number)?.optString("checkedAt").orEmpty())
            if (old == null || stamp >= old) periods.put(number, entry)
        }
        val completedAt = listOfNotNull(millis(previous?.optString("completedAt").orEmpty()), millis(next.optString("completedAt"))).maxOrNull()
        return JSONObject().put("complete",periods.length()>0).put("fullDay",(1..12).all { periods.has(it.toString()) })
            .put("periods",periods).put("completedAt",completedAt?.let { Instant.ofEpochMilli(it).toString() }.orEmpty())
    }
}

internal object RoomWeekJobs {
    private fun name(key:String) = "room-week-$key"
    fun schedule(context:Context,key:String,finishing:Boolean=false) {
        val now = System.currentTimeMillis()
        val at = RoomWeekPolicy.nextRun(now, ZoneId.systemDefault())
        val work = OneTimeWorkRequestBuilder<RoomWeekWorker>()
            .setInitialDelay(at-now,TimeUnit.MILLISECONDS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setInputData(workDataOf("key" to key)).build()
        WorkManager.getInstance(context).enqueueUniqueWork(name(key),if(finishing) ExistingWorkPolicy.APPEND_OR_REPLACE else ExistingWorkPolicy.KEEP,work)
    }
    fun cancel(context:Context,key:String) {
        WorkManager.getInstance(context).cancelUniqueWork(name(key))
    }
}

class RoomWeekWorker(context:Context,params:WorkerParameters):Worker(context,params) {
    @Volatile private var wire:TransportSchoolWire?=null

    override fun doWork():Result {
        val context=applicationContext
        val key=inputData.getString("key")?:return Result.success()
        val jobs=BackgroundJobs(context)
        val plan=jobs.files.read(key,"plan")?:return Result.success()
        val account=plan.optString("account")
        val today=LocalDate.now(ZoneId.of("Asia/Shanghai"))
        var retry=false
        val periods = Executors.newFixedThreadPool(3)
        try {
            // The notification task may prepare shortly before delivery. Let
            // it finish first, regardless of whether it will send a notification.
            val summaryRunning=synchronized(ReminderState.lock){
                if(ReminderState.active(context)!=account)return Result.success()
                val summary=ReminderFiles(context).read(account,"summary")
                summary?.optBoolean("running")==true&&summary.optLong("delivery")+15*60_000>System.currentTimeMillis()
            }
            if(summaryRunning){retry=true;return Result.retry()}
            val record=synchronized(AndroidAccounts.lock){AndroidAccounts.vault(context).load(account)}
            val now=System.currentTimeMillis()
            if(!record.eligible(now))return Result.success()
            val building=plan.getString("building")
            val dates=RoomWeekPolicy.due(today,RoomWeekPolicy.monday(today).plusDays(6),now) { jobs.cachedRoomDay(account,building,it) }
            if(dates.isEmpty())return Result.success(workDataOf("days" to 0))
            val sessions=AndroidSchoolSessions.pool(context)
            val transport=TransportSchoolWire(SchoolTransport(sessions::client),sessions,account)
            wire=transport
            fun cancelled() = isStopped || !record.eligible(System.currentTimeMillis())
            fun stopped() = cancelled() || !samePlan(jobs,key,plan) || LocalDate.now(ZoneId.of("Asia/Shanghai")) != today
            val client=BackgroundSchoolClient(transport,stopped=::cancelled)
            val cached = RoomWeekPolicy.refill(
                dates, ::stopped,
                alreadyFresh = { RoomWeekPolicy.fresh(jobs.cachedRoomDay(account,building,it),System.currentTimeMillis()) },
                authenticate = {
                    try {
                        var config: JSONObject? = null
                        if (transport.beginSession()) try { config = client.validateSession() } catch (error: BackgroundSchoolFailure) {
                            if (error.reason == "CAPTCHA_REQUIRED" || error.code !in listOf("AUTH_REQUIRED","AUTH_EXPIRED")) throw error
                            transport.discardSession()
                        }
                        config ?: client.authenticate(account,record.vpnPassword,record.jwPassword)
                    } finally {
                        transport.finishSession()
                    }
                },
                query = { school, date ->
                    RoomDayRequests.day(account,building,date) { client.day(school,building,date,budgetMs=90_000,executor=periods) }
                },
                store = { date, day ->
                    synchronized(AndroidAccounts.lock) {
                        val active = AndroidAccounts.vault(context).load(account)
                        if (stopped() || active.lastManualLogin != record.lastManualLogin || !active.eligible(System.currentTimeMillis())) false
                        else {
                            jobs.storeRoomWeek(account,building,date,day,background=true)
                            true
                        }
                    }
                }
            )
            return Result.success(workDataOf("days" to cached))
        } catch(e:BackgroundSchoolFailure){
            // A failed background login must leave the saved week and foreground login available.
            return Result.success(workDataOf("outcome" to (e.reason?:e.code)))
        } catch(_:Exception){
            return Result.success(workDataOf("outcome" to "UNAVAILABLE"))
        } finally {
            periods.shutdownNow()
            wire?.close()
            if(!retry&&!isStopped&&jobs.files.read(key,"plan")!=null) RoomWeekJobs.schedule(context,key,true)
        }
    }
    private fun samePlan(jobs:BackgroundJobs,key:String,plan:JSONObject):Boolean =
        jobs.files.read(key,"plan")?.optString("generation")==plan.optString("generation")

    override fun onStopped(){wire?.close();super.onStopped()}
}

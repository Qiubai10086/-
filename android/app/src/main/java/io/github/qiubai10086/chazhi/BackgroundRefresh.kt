package io.github.qiubai10086.chazhi

import android.content.Context
import android.util.AtomicFile
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.time.Instant
import java.time.ZoneId
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

internal object AndroidAccounts {
    // Plugin and worker share one lock/store: no lost invalidation/preference updates.
    val lock = Any()
    private var store: VaultStore? = null
    fun vault(context: Context): VaultStore = synchronized(lock) {
        store ?: VaultStore(AndroidVaultCrypto(), PrivateVaultBlobs(File(context.noBackupFilesDir,"secure-vault"))).also { store=it }
    }
}

internal object BackgroundPolicy {
    fun inHours(hour: Int) = hour in 7 until 22
    fun allowed(record: VaultRecord, now: Long, hour: Int) = inHours(hour) && record.eligible(now)
    fun missedRuns(planAt:Long,guideAt:Long,updatedAt:Long,lastRun:Long,now:Long,zone:ZoneId):Int {
        val anchor=maxOf(planAt,guideAt,updatedAt,lastRun)
        if(anchor<=0||anchor>=now)return 0
        val start=Instant.ofEpochMilli(anchor).atZone(zone)
        val current=Instant.ofEpochMilli(now)
        var hour=start.withMinute(0).withSecond(0).withNano(0)
        if(hour.toInstant()<start.toInstant())hour=hour.plusHours(1)
        var missed=0
        // An hour counts only once its complete window has elapsed.
        while(hour.plusHours(1).toInstant()<=current && missed<3){
            if(inHours(hour.hour))missed++
            hour=hour.plusHours(1)
        }
        return missed
    }
    fun timetableDue(last:Long,now:Long)=last<=0||now>=last&&now-last>=6*60*60*1000L
}

/** Only query results + account/building configuration; never passwords/cookies. */
internal class BackgroundFiles(directory: File) {
    private val root = directory.apply { check(isDirectory || mkdirs()) }
    fun key(account: String) = MessageDigest.getInstance("SHA-256").digest(account.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
    private fun path(key: String, kind: String): AtomicFile { require(Regex("[a-f0-9]{64}").matches(key)); return AtomicFile(File(root,"$key.$kind.json")) }
    fun read(key: String, kind: String): JSONObject? {
        val f=path(key,kind)
        if(!f.baseFile.exists()&&!File(f.baseFile.path+".bak").exists())return null
        return f.openRead().bufferedReader(Charsets.UTF_8).use { JSONObject(it.readText()) }
    }
    fun write(key: String, kind: String, value: JSONObject) {
        val f=path(key,kind);val stream=f.startWrite()
        try { stream.write(value.toString().toByteArray(Charsets.UTF_8)); f.finishWrite(stream) } catch(e:Exception) { f.failWrite(stream);throw e }
    }
    fun remove(key: String) { path(key,"plan").delete();path(key,"result").delete() }
}

// Foreground, hourly worker and reminder digest share an in-flight day.
internal object RoomDayRequests {
    private data class Key(val account:String,val building:String,val date:String)
    class Request(val id:String=UUID.randomUUID().toString(),val result:CompletableFuture<JSONObject?> = CompletableFuture())
    private val pending=mutableMapOf<Key,Request>()

    fun claim(account:String,building:String,date:String):Pair<Request,Boolean> = synchronized(pending) {
        val key=Key(account,building,date)
        pending[key]?.let { return@synchronized it to false }
        Request().also { pending[key]=it } to true
    }
    fun finish(account:String,building:String,date:String,id:String,value:JSONObject?) {
        val request=synchronized(pending) {
            val key=Key(account,building,date)
            if(pending[key]?.id==id)pending.remove(key)else null
        }
        request?.result?.complete(value)
    }
    fun day(account:String,building:String,date:String,load:()->JSONObject):JSONObject? {
        val (request,owner)=claim(account,building,date)
        if(!owner)return request.result.get(105,TimeUnit.SECONDS)?.takeIf { it.optBoolean("fullDay") }
        var value:JSONObject?=null
        try { value=load();return value }
        finally { finish(account,building,date,request.id,value) }
    }
}

internal class BackgroundJobs(private val context: Context) {
    val files=BackgroundFiles(File(context.noBackupFilesDir,"background-refresh"))
    private fun name(key: String)="school-refresh-$key"
    fun configure(account: String, building: String) = synchronized(AndroidAccounts.lock) {
        require(account.isNotBlank()&&account.length<=200&&building.length<=200)
        val record=AndroidAccounts.vault(context).list().find { it.account==account }
        if(record==null||!record.eligible(System.currentTimeMillis())) { cancel(account);return@synchronized }
        val key=files.key(account);val old=files.read(key,"plan")
        val plan=old?:JSONObject().put("account",account)
        if(old==null||old.optString("building")!=building||old.optLong("configuredAt")<=0){
            plan.put("building",building).put("generation",UUID.randomUUID().toString())
            if(plan.optLong("configuredAt")<=0)plan.put("configuredAt",System.currentTimeMillis())
            files.write(key,"plan",plan)
        }
        reconcile(account);ReminderCenter.replan(context)
    }
    fun reconcile(account: String) = synchronized(AndroidAccounts.lock) {
        val record=AndroidAccounts.vault(context).list().find { it.account==account };val key=files.key(account)
        if(record==null||!record.eligible(System.currentTimeMillis())) { cancel(account);return@synchronized }
        if(files.read(key,"plan")==null)return@synchronized
        val request=PeriodicWorkRequestBuilder<SchoolRefreshWorker>(1,TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).setRequiresBatteryNotLow(true).build())
            .setInputData(androidx.work.workDataOf("key" to key)).build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(name(key),ExistingPeriodicWorkPolicy.KEEP,request)
    }
    fun cancel(account: String) = synchronized(AndroidAccounts.lock) {
        val key=files.key(account);WorkManager.getInstance(context).cancelUniqueWork(name(key));files.remove(key)
        synchronized(ReminderState.lock){RoomSummaryJobs.cancel(context,account);ReminderCenter.replan(context)}
    }
    fun read(account: String): JSONObject? = synchronized(AndroidAccounts.lock) {
        val record=AndroidAccounts.vault(context).list().find { it.account==account }
        if(record==null||!record.eligible(System.currentTimeMillis()))return@synchronized null
        files.read(files.key(account),"result")
    }
    fun health(account:String,workActive:Boolean,guideAt:Long,updatedAt:Long):JSONObject = synchronized(AndroidAccounts.lock) {
        val now=System.currentTimeMillis()
        val record=AndroidAccounts.vault(context).list().find { it.account==account }
        val plan=files.read(files.key(account),"plan")
        val enabled=workActive && record?.eligible(now)==true && plan!=null
        if(enabled&&plan!=null&&plan.optLong("configuredAt")<=0)files.write(files.key(account),"plan",plan.put("configuredAt",now))
        val missed=if(enabled && plan!=null)BackgroundPolicy.missedRuns(plan.optLong("configuredAt"),guideAt,updatedAt,plan.optLong("lastRun"),now,ZoneId.systemDefault())else 0
        JSONObject().put("enabled",enabled).put("missedRuns",missed)
    }
    fun status(account: String): JSONObject? {
        val records=WorkManager.getInstance(context).getWorkInfosForUniqueWork(name(files.key(account))).get()
        val work=records.firstOrNull { !it.state.isFinished }?:records.lastOrNull()?:return null
        return JSONObject().put("state",work.state.name).put("active",!work.state.isFinished).put("stopReason",work.stopReason)
            .put("attempts",work.runAttemptCount).put("outcome",work.outputData.getString("outcome")?:JSONObject.NULL)
    }
}

class SchoolRefreshWorker(context: Context, params: WorkerParameters) : Worker(context,params) {
    @Volatile private var wire:TransportSchoolWire?=null
    override fun doWork(): Result {
        val jobs=BackgroundJobs(applicationContext);val key=inputData.getString("key")?:return Result.success()
        var startedRecord: VaultRecord?=null;var startedGeneration: String?=null
        var outcome="SKIPPED"
        try {
            val snapshot=synchronized(AndroidAccounts.lock) {
                val plan=jobs.files.read(key,"plan")?:return Result.success()
                val record=AndroidAccounts.vault(applicationContext).load(plan.getString("account"))
                val now=System.currentTimeMillis()
                if(!BackgroundPolicy.allowed(record,now,Instant.ofEpochMilli(now).atZone(ZoneId.systemDefault()).hour))return Result.success()
                jobs.files.write(key,"plan",plan.put("lastRun",now))
                record to plan
            }
            val (record,plan)=snapshot
            startedRecord=record;startedGeneration=plan.getString("generation")
            val sessions=AndroidSchoolSessions.pool(applicationContext)
            val currentWire=TransportSchoolWire(SchoolTransport(sessions::client),sessions,record.account);wire=currentWire
            val client=BackgroundSchoolClient(currentWire,allowMissingEnd=true,stopped={isStopped||!BackgroundPolicy.allowed(record,System.currentTimeMillis(),Instant.now().atZone(ZoneId.systemDefault()).hour)})
            var config:JSONObject?=null
            try {
                if(currentWire.beginSession())try{config=client.validateSession()}catch(e:BackgroundSchoolFailure){
                    if(e.reason=="CAPTCHA_REQUIRED"||e.code !in listOf("AUTH_REQUIRED","AUTH_EXPIRED"))throw e
                    currentWire.discardSession()
                }
                if(config==null)config=client.authenticate(record.account,record.vpnPassword,record.jwPassword)
            }finally{currentWire.finishSession()}
            val currentConfig=requireNotNull(config).put("account",record.account)
            val date=Instant.now().atZone(ZoneId.of("Asia/Shanghai")).toLocalDate().toString()
            val building=plan.getString("building")
            // Serial queries keep background concurrency at one; no extra retries.
            // A missing date limit permits the grade calendar fallback, not an unbounded room query.
            val day=if(currentConfig.has("maxDate"))RoomDayRequests.day(record.account,building,date){client.day(currentConfig,building,date)}else null
            val exams=client.exams(currentConfig)
            val previous=synchronized(AndroidAccounts.lock){jobs.files.read(key,"result")}
            val oldTimetable=previous?.optJSONObject("timetable").takeIf{previous?.optJSONObject("defaults")?.toString()==currentConfig.getJSONObject("defaults").toString()}
            var timetableAttempt=previous?.optLong("timetableAttempt")?:0L
            val timetable=if(BackgroundPolicy.timetableDue(timetableAttempt,System.currentTimeMillis())){
                timetableAttempt=System.currentTimeMillis()
                try{BackgroundTimetable(currentWire,System::currentTimeMillis,{Thread.sleep(200)},{isStopped||!BackgroundPolicy.inHours(Instant.now().atZone(ZoneId.systemDefault()).hour)}).fetch(currentConfig)}catch(e:BackgroundSchoolFailure){if(e.code in listOf("AUTH_REQUIRED","AUTH_EXPIRED","CAPTCHA_REQUIRED","CANCELLED"))throw e;oldTimetable}
            }else oldTimetable
            val instant=Instant.now()
            val term=GradePolling.current(currentConfig)
            var grades=previous?.optJSONObject("grades")
            var makeups=previous?.optJSONObject("makeups")
            var gradeRecord:JSONObject?=null
            var newMakeups=emptyList<JSONObject>()
            val localSnapshot=ReminderCenter.gradeBaseline(applicationContext,record.account)?:grades
            val gradeDate=instant.atZone(GradePolling.schoolZone).toLocalDate()
            val window=term?.let{GradePolling.makeupWindow(currentConfig,it,gradeDate)}
            if(term!=null&&GradePolling.inTerm(currentConfig,term,gradeDate)&&
                GradePolling.ended(exams,instant,GradePolling.termStart(currentConfig,term))&&
                GradePolling.due(plan.optLong("gradeAttempt").takeIf{plan.optString("gradeTerm")==term.key}?:0,
                    instant,ZoneId.systemDefault(),GradePolling.allIssued(timetable,GradePolling.term(localSnapshot,term)))){
                if(!recordAttempt(jobs,key,plan,"grade",term.key,instant.toEpochMilli()))return Result.success()
                gradeRecord=optionalQuery{client.grades(currentConfig,term)}
                gradeRecord?.let{grades=GradePolling.withTerm(localSnapshot,term,it,Instant.now(),GradePolling.term(localSnapshot,term)!=null)}
            }
            if(window!=null&&plan.optString("makeupDay")!="${window.id}|$date"){
                val scores=grades?:localSnapshot
                val oldRecord=GradePolling.term(scores,window.old)
                // A missing preceding-term snapshot needs one read before we know if makeup exams apply.
                if(oldRecord==null||GradePolling.failures(scores,window.old).isNotEmpty()){
                    if(!recordAttempt(jobs,key,plan,"makeup","${window.id}|$date"))return Result.success()
                    var withOld=scores
                    if(oldRecord==null)optionalQuery{client.grades(currentConfig,window.old)}?.let{
                        withOld=GradePolling.withTerm(scores,window.old,it,Instant.now(),false);grades=withOld
                    }
                    val failures=GradePolling.failures(withOld,window.old)
                    if(failures.isNotEmpty())optionalQuery{
                        val first=client.exams(currentConfig,window.old.year,window.old.term,scheduledOnly=true)
                        val second=client.exams(currentConfig,window.next.year,window.next.term,scheduledOnly=true)
                        val checked=Instant.now().toString()
                        val matches=GradePolling.matchMakeups(window,failures,first,second)
                        val previousMakeups=makeups?.takeIf{it.optString("window")==window.id}
                        newMakeups=GradePolling.newMakeups(previousMakeups,matches,exams)
                        makeups=JSONObject().put("complete",true).put("window",window.id).put("exams",org.json.JSONArray(matches))
                            .put("checkedAt",checked).put("firstSeenAt",previousMakeups?.optString("firstSeenAt")?.takeIf{matches.isNotEmpty()&&previousMakeups.optJSONArray("exams")?.length()!=0}?:checked)
                    }
                }
            }
            synchronized(AndroidAccounts.lock) {
                val latest=jobs.files.read(key,"plan")
                val current=AndroidAccounts.vault(applicationContext).load(record.account)
                if(!isStopped&&latest?.optString("generation")==plan.getString("generation")&&current.lastManualLogin==record.lastManualLogin&&BackgroundPolicy.allowed(current,System.currentTimeMillis(),Instant.now().atZone(ZoneId.systemDefault()).hour)) {
                    val value=JSONObject().put("account",record.account).put("defaults",currentConfig.getJSONObject("defaults"))
                        .put("date",date).put("building",building).put("day",day).put("exams",exams).put("timetable",timetable).put("timetableAttempt",timetableAttempt).put("grades",grades).put("makeups",makeups).put("checkedAt",Instant.now().toString())
                    jobs.files.write(key,"result",value)
                    outcome="COMPLETE"
                }
            }
            if(outcome=="COMPLETE"){
                if(day!=null)ReminderCenter.record(applicationContext,record.account,"rooms",JSONObject(currentConfig.toString()).put("date",date).put("building",building),day)
                ReminderCenter.record(applicationContext,record.account,"exams",currentConfig,exams)
                if(timetable!==oldTimetable&&timetable!=null)ReminderCenter.record(applicationContext,record.account,"timetable",currentConfig,timetable)
                if(term!=null&&gradeRecord!=null)ReminderCenter.recordBackgroundGrades(applicationContext,record.account,term,requireNotNull(gradeRecord))
                if(newMakeups.isNotEmpty())ReminderCenter.recordMakeups(applicationContext,record.account,newMakeups)
                ReminderCenter.commitRefresh(applicationContext)
            }
        } catch(e: BackgroundSchoolFailure) {
            outcome=e.reason?:e.code
            if(e.reason in listOf("CAPTCHA_REQUIRED","PASSWORD_INVALID")||e.code=="CAPTCHA_REQUIRED") {
                synchronized(AndroidAccounts.lock) {
                    val plan=jobs.files.read(key,"plan")
                    if(plan!=null&&plan.optString("generation")==startedGeneration) {
                        val account=plan.getString("account")
                        val vault=AndroidAccounts.vault(applicationContext)
                        if(vault.list().find { it.account==account }?.lastManualLogin==startedRecord?.lastManualLogin) {
                            vault.save(account,invalidReason=e.reason?:"CAPTCHA_REQUIRED",autoLoginEnabled=false)
                            AndroidSchoolSessions.pool(applicationContext).discard(account)
                            ReminderCenter.deactivate(applicationContext,account)
                            jobs.cancel(account)
                        }
                    }
                }
            }
            // Sanitized result only. A transient school/network failure waits for the next hour.
        } catch(e: VaultFailure) {
            outcome=e.reason
        } catch(_: Exception) {
            outcome="UNAVAILABLE"
            // Keystore unavailable/expired/cancelled/network: no credentials, URLs or exception body logged.
        } finally { wire?.close() }
        return Result.success(androidx.work.workDataOf("outcome" to outcome))
    }
    private fun recordAttempt(jobs:BackgroundJobs,key:String,plan:JSONObject,kind:String,scope:String,at:Long=0):Boolean =
        synchronized(AndroidAccounts.lock) {
            val latest=jobs.files.read(key,"plan")?:return@synchronized false
            if(isStopped||latest.optString("generation")!=plan.optString("generation"))return@synchronized false
            if(kind=="grade")latest.put("gradeTerm",scope).put("gradeAttempt",at)
            else latest.put("makeupDay",scope)
            jobs.files.write(key,"plan",latest)
            true
        }
    private fun <T> optionalQuery(fetch:()->T):T? = try{fetch()}catch(e:BackgroundSchoolFailure){
        if(e.code in listOf("AUTH_REQUIRED","AUTH_EXPIRED","CAPTCHA_REQUIRED","CANCELLED"))throw e
        null
    }
    override fun onStopped() { wire?.close();super.onStopped() }
}

@CapacitorPlugin(name="BackgroundRefresh")
class BackgroundRefreshPlugin : Plugin() {
    private val executor=Executors.newSingleThreadExecutor()
    private fun perform(call: PluginCall, action: () -> JSObject) { executor.execute {
        try { call.resolve(action()) } catch(_:Exception) { call.reject("无法读取本机后台更新","BACKGROUND_UNAVAILABLE") }
    } }
    @PluginMethod fun claimRoomDay(call:PluginCall) {
        val account=call.getString("account")?:return call.reject("缺少账号","INVALID_REQUEST")
        val building=call.getString("building")?:return call.reject("缺少教学楼","INVALID_REQUEST")
        val date=call.getString("date")?:return call.reject("缺少日期","INVALID_REQUEST")
        val (request,owner)=RoomDayRequests.claim(account,building,date)
        if(owner)call.resolve(JSObject().put("ticket",request.id))
        else request.result.whenComplete { value,error ->
            if(error==null)call.resolve(JSObject().put("day",value?:JSONObject.NULL))
            else call.reject("同一日期查询未完成","BACKGROUND_UNAVAILABLE")
        }
    }
    @PluginMethod fun finishRoomDay(call:PluginCall)=perform(call) {
        RoomDayRequests.finish(requireNotNull(call.getString("account")),requireNotNull(call.getString("building")),
            requireNotNull(call.getString("date")),requireNotNull(call.getString("ticket")),call.getObject("day"))
        JSObject().put("ok",true)
    }
    @PluginMethod fun configure(call: PluginCall) = perform(call) {
        BackgroundJobs(context).configure(requireNotNull(call.getString("account")),requireNotNull(call.getString("building")));JSObject().put("ok",true)
    }
    @PluginMethod fun read(call: PluginCall) = perform(call) {
        val jobs=BackgroundJobs(context);val account=requireNotNull(call.getString("account"))
        val result=jobs.read(account)
        val status=jobs.status(account)
        val guideAt=synchronized(ReminderState.lock){ReminderFiles(context).meta().optLong("guideConfiguredAt")}
        @Suppress("DEPRECATION")
        val updatedAt=context.packageManager.getPackageInfo(context.packageName,0).lastUpdateTime
        JSObject().put("result",result?:JSONObject.NULL).put("job",status?:JSONObject.NULL)
            .put("health",jobs.health(account,status?.optBoolean("active")==true,guideAt,updatedAt))
    }
    @PluginMethod fun cancel(call: PluginCall) = perform(call) { BackgroundJobs(context).cancel(requireNotNull(call.getString("account")));JSObject().put("ok",true) }
    override fun handleOnDestroy() { executor.shutdown();super.handleOnDestroy() }
}

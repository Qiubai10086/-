package io.github.qiubai10086.chazhi

import android.content.Context
import android.text.TextPaint
import androidx.work.*
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.TimeUnit

internal object RoomSummaryJobs {
    private fun name(c:Context,a:String)="room-summary-"+ReminderFiles(c).key(a)
    fun cancel(c:Context,a:String){WorkManager.getInstance(c).cancelUniqueWork(name(c,a));val f=ReminderFiles(c);f.write(a,"summary",JSONObject());f.read(a,"pending")?.let{it.remove("roomEvent");f.write(a,"pending",it)}}
    /** Called under ReminderState.lock; never touches the Vault/AndroidAccounts lock. */
    fun configure(c:Context,a:String,finishing:Boolean=false){
        val f=ReminderFiles(c);val p=f.preferences(a);val plan=BackgroundJobs(c).files.let{it.read(it.key(a),"plan")}
        if(!ReminderCenter.permitted(c)||!p.optBoolean("roomSummary")||plan==null||p.optBoolean("favoritesOnly")&&p.getJSONArray("favorites").length()==0){cancel(c,a);return}
        val old=f.read(a,"summary");val now=System.currentTimeMillis();var delivery=RoomSummary.nextDelivery(now,p.getString("roomTime"),ZoneId.systemDefault())
        if(old?.optLong("attemptedDelivery")==delivery.toInstant().toEpochMilli()&&!old.optBoolean("running"))delivery=delivery.plusDays(1)
        val at=delivery.toInstant().toEpochMilli()
        val signature=listOf(at,plan.getString("building"),plan.getString("generation"),f.meta().optLong("generation")).joinToString("|")
        if(old?.optString("signature")==signature)return
        val summary=JSONObject().put("signature",signature).put("delivery",at).put("date",RoomSummary.targetDate(delivery).toString()).put("building",plan.getString("building")).put("generation",plan.getString("generation")).put("attemptedDelivery",old?.optLong("attemptedDelivery")?:0)
        f.write(a,"summary",summary)
        val work=OneTimeWorkRequestBuilder<RoomSummaryWorker>().setInitialDelay(maxOf(0,at-now-30*60000L),TimeUnit.MILLISECONDS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).setRequiresBatteryNotLow(true).build()).setInputData(workDataOf("account" to a,"signature" to signature)).build()
        WorkManager.getInstance(c).enqueueUniqueWork(name(c,a),if(finishing)ExistingWorkPolicy.APPEND_OR_REPLACE else ExistingWorkPolicy.REPLACE,work)
    }
}
class RoomSummaryWorker(c:Context,p:WorkerParameters):Worker(c,p){
    @Volatile private var wire:TransportSchoolWire?=null
    override fun doWork():Result {
        val c=applicationContext;val a=inputData.getString("account")?:return Result.success();val signature=inputData.getString("signature")?:return Result.success()
        try{
            val record=synchronized(AndroidAccounts.lock){AndroidAccounts.vault(c).load(a)};if(!record.eligible(System.currentTimeMillis()))return Result.success()
            val snapshot=synchronized(ReminderState.lock){val f=ReminderFiles(c);val plan=f.read(a,"summary")?:return Result.success();if(f.meta().optString("account")!=a||plan.optString("signature")!=signature||!f.preferences(a).optBoolean("roomSummary")||!ReminderCenter.permitted(c))return Result.success();f.write(a,"summary",plan.put("running",true).put("attemptedDelivery",plan.getLong("delivery")));plan to f.read(a,"rooms")}
            val (plan,cached)=snapshot;val date=plan.getString("date");val building=plan.getString("building")
            val config:JSONObject;val day:JSONObject
            if(RoomSummary.cacheHit(cached,date,building,System.currentTimeMillis())){config=cached!!.getJSONObject("config");day=cached.getJSONObject("data")}
            else{
                val sessions=AndroidSchoolSessions.pool(c);val w=TransportSchoolWire(SchoolTransport(sessions::client),sessions,a);wire=w
                val client=BackgroundSchoolClient(w,stopped={isStopped||!record.eligible(System.currentTimeMillis())});var value:JSONObject?=null
                try{if(w.beginSession())try{value=client.validateSession()}catch(e:BackgroundSchoolFailure){if(e.reason=="CAPTCHA_REQUIRED"||e.code !in listOf("AUTH_REQUIRED","AUTH_EXPIRED"))throw e;w.discardSession()};if(value==null)value=client.authenticate(a,record.vpnPassword,record.jwPassword)}finally{w.finishSession()}
                config=requireNotNull(value).put("account",a).put("date",date).put("building",building);day=RoomDayRequests.day(a,building,date){client.day(config,building,date)}?:return Result.success()
            }
            // Vault eligibility is checked outside ReminderState.lock (global lock ordering).
            val current=synchronized(AndroidAccounts.lock){AndroidAccounts.vault(c).load(a)};if(!current.eligible(System.currentTimeMillis())||current.lastManualLogin!=record.lastManualLogin||isStopped)return Result.success()
            val jobs=BackgroundJobs(c);val key=jobs.files.key(a)
            synchronized(AndroidAccounts.lock){val currentPlan=jobs.files.read(key,"plan");if(currentPlan?.optString("generation")!=plan.getString("generation"))return Result.success();val result=jobs.files.read(key,"result")?:JSONObject();result.put("account",a).put("defaults",config.getJSONObject("defaults")).put("date",date).put("building",building).put("day",day).put("checkedAt",Instant.now().toString());jobs.files.write(key,"result",result)}
            synchronized(ReminderState.lock){val f=ReminderFiles(c);if(f.meta().optString("account")!=a||f.read(a,"summary")?.optString("signature")!=signature)return Result.success()
                ReminderCenter.record(c,a,"rooms",config,day)
                val p=f.preferences(a);val titleBuilding=config.optJSONArray("buildings")?.let{rows->(0 until rows.length()).map{rows.getJSONObject(it)}.find{it.optString("value")==building}?.optString("text")}?:building
                val paint=TextPaint().apply{textSize=14*c.resources.displayMetrics.scaledDensity};val width=c.resources.displayMetrics.widthPixels-64*c.resources.displayMetrics.density
                val summary=RoomSummary.text(day,p,date,titleBuilding,date>Instant.ofEpochMilli(plan.getLong("delivery")).atZone(ZoneId.systemDefault()).toLocalDate().toString()){paint.measureText(it)<=width}
                if(summary!=null)ReminderCenter.summary(c,a,ReminderEvent("room-summary|$date","rooms",maxOf(System.currentTimeMillis()+1000,plan.getLong("delivery")),summary.title,summary.lines.joinToString("\n"),summary.target.put("building",building)))
            }
            return Result.success(workDataOf("outcome" to "COMPLETE"))
        }catch(e:BackgroundSchoolFailure){if(e.reason in listOf("PASSWORD_INVALID","CAPTCHA_REQUIRED")||e.code=="CAPTCHA_REQUIRED")synchronized(AndroidAccounts.lock){val vault=AndroidAccounts.vault(c);if(vault.list().any{it.account==a}){vault.save(a,invalidReason=e.reason?:"CAPTCHA_REQUIRED",autoLoginEnabled=false);AndroidSchoolSessions.pool(c).discard(a);BackgroundJobs(c).cancel(a);ReminderCenter.deactivate(c,a)}};return Result.success(workDataOf("outcome" to (e.reason?:e.code)))}
        catch(_:Exception){return Result.success(workDataOf("outcome" to "UNAVAILABLE"))}
        finally{wire?.close();synchronized(ReminderState.lock){if(ReminderState.active(c)==a){val f=ReminderFiles(c);val p=f.read(a,"summary");if(p?.optString("signature")==signature){f.write(a,"summary",p.put("running",false));RoomSummaryJobs.configure(c,a,true)}}}}
    }
    override fun onStopped(){wire?.close();super.onStopped()}
}

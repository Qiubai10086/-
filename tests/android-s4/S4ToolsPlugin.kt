package io.github.qiubai10086.chazhi

import android.app.NotificationManager
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.Manifest
import androidx.core.app.NotificationCompat
import com.getcapacitor.*
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.*
import java.time.LocalDate
import java.time.ZoneId
import java.security.MessageDigest

/** Compiled only with CHAZHI_S4_TEST_TOOLS=1. No real account/store access. */
@CapacitorPlugin(name="S4Tools",permissions=[Permission(alias="notifications",strings=[Manifest.permission.POST_NOTIFICATIONS])])
class S4ToolsPlugin:Plugin() {
    private fun scoped()=S4FixtureContext(context)
    private fun files():ReminderFiles {val c=scoped();require(c.storage.noBackup.isDirectory);return ReminderFiles(c).also{require(it.meta().optBoolean("fixtureActive"))}}
    private fun samples():S4ReminderSamples {val meta=files().meta();return S4ReminderSamples(meta.optLong("createdAt",System.currentTimeMillis()),ZoneId.systemDefault())}
    private fun permitted()=context.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
    private fun perform(call:PluginCall,fn:()->JSObject){ReminderCenter.async {try{synchronized(ReminderState.lock){call.resolve(fn())}}catch(_:Exception){call.reject("虚构夹具操作未完成；不读取真实账号，请检查测试时段和授权","FIXTURE_UNAVAILABLE")}}}
    private fun state():JSObject {
        val f=files();val meta=f.meta();val p=f.preferences(account);val schedule=f.read(account,"schedule")?.optJSONArray("events")?:JSONArray();val scheduled=meta.optJSONObject("scheduled")?:JSONObject()
        val rows=JSONArray();for(i in 0 until schedule.length()){val row=schedule.getJSONObject(i);rows.put(JSONObject().put("key",row.getString("key")).put("at",row.getLong("at")).put("channel",row.getString("channel")).put("exact",scheduled.optJSONObject(row.getString("key"))?.optBoolean("exact")?:false))}
        return JSObject().put("account",account).put("permission",permitted()).put("asked",meta.optBoolean("permissionAsked"))
            .put("preferences",p).put("effective",ReminderPreferences.effective(p,permitted())).put("defaultsHintPending",JSONArray())
            .put("report",JSONObject().put("at",meta.optLong("targetAt")).put("emptyTomorrowAlarms",meta.optInt("emptyTomorrowAlarms",-1)).put("scheduled",rows).put("delivered",meta.optJSONArray("delivered")?:JSONArray())
                .put("exactAvailable",Build.VERSION.SDK_INT<31||context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()))
    }
    @PluginMethod fun fixtureStatus(call:PluginCall)=perform(call){val c=scoped();JSObject().put("active",c.storage.noBackup.exists()&&ReminderFiles(c).meta().optBoolean("fixtureActive"))}
    @PluginMethod fun fixtureEnter(call:PluginCall)=perform(call){val c=scoped();c.storage.enter();val f=ReminderFiles(c);if(!f.meta().optBoolean("fixtureActive"))f.meta(JSONObject().put("account",account).put("generation",1).put("fixtureActive",true).put("createdAt",System.currentTimeMillis()));f.preferences(account);state().put("config",samples().config)}
    @PluginMethod fun fixtureState(call:PluginCall)=perform(call){state()}
    @PluginMethod fun fixtureData(call:PluginCall)=perform(call){val s=samples();JSObject().put("config",s.config).put("timetable",s.timetable()).put("exams",s.exams(files().meta().optBoolean("moved"),files().meta().optBoolean("added"))).put("day",s.day())}
    @PluginMethod fun fixtureUpdate(call:PluginCall)=perform(call){val f=files();f.write(account,"prefs",ReminderPreferences.update(f.preferences(account),requireNotNull(call.getString("key")),call.data.opt("value")));ReminderCenter.replan(scoped());state()}
    @PluginMethod fun fixturePrepare(call:PluginCall)=perform(call){
        require(permitted());val c=scoped();val f=ReminderFiles(c);val s=S4ReminderSamples(System.currentTimeMillis(),ZoneId.systemDefault());s.checkWindow()
        f.meta(f.meta().put("createdAt",s.now).put("targetAt",s.at).put("scheduled",JSONObject()).put("delivered",JSONArray()).put("moved",false).put("added",false))
        f.write(account,"prefs",s.preferences());f.write(account,"pending",JSONObject())
        f.forgetSnapshotForFixture()
        ReminderCenter.record(c,account,"timetable",s.config,s.timetable(true))
        val empty=f.read(account,"schedule")!!.getJSONArray("events");f.meta(f.meta().put("emptyTomorrowAlarms",(0 until empty.length()).count{empty.getJSONObject(it).getString("channel")=="tomorrow"}))
        ReminderCenter.record(c,account,"timetable",s.config,s.timetable());ReminderCenter.record(c,account,"exams",s.config,s.exams());state()
    }
    @PluginMethod fun fixtureMove(call:PluginCall)=perform(call){val s=samples();val f=files();f.meta(f.meta().put("moved",true));ReminderCenter.record(scoped(),account,"exams",s.config,s.exams(true,f.meta().optBoolean("added")));state()}
    @PluginMethod fun fixtureAddExam(call:PluginCall)=perform(call){
        require(call.getString("view") in listOf("classrooms","timetable")){"先切到考试以外的页面"}
        val s=samples();val f=files();f.meta(f.meta().put("added",true));ReminderCenter.record(scoped(),account,"exams",s.config,s.exams(f.meta().optBoolean("moved"),true));ReminderCenter.commitRefresh(scoped());state()
    }
    @PluginMethod fun fixtureReplan(call:PluginCall)=perform(call){ReminderCenter.replan(scoped());state()}
    @PluginMethod fun fixtureConsumeTap(call:PluginCall)=perform(call){JSObject().put("target",ReminderCenter.consumeTap(scoped())?:JSONObject.NULL)}
    @PluginMethod fun fixturePermission(call:PluginCall){synchronized(ReminderState.lock){val f=files();f.meta(f.meta().put("permissionAsked",true))};if(Build.VERSION.SDK_INT>=33&&!permitted())requestPermissionForAlias("notifications",call,"fixturePermissionResult")else perform(call){state()}}
    @PermissionCallback private fun fixturePermissionResult(call:PluginCall)=perform(call){state()}
    override fun handleOnNewIntent(intent:Intent){notifyListeners("tapReady",JSObject(),true)}
    @PluginMethod fun fixtureClear(call:PluginCall)=perform(call){
        val c=scoped();val f=ReminderFiles(c);val rows=f.read(account,"schedule")?.optJSONArray("events")?:JSONArray()
        for(i in 0 until rows.length()){
            val intent=Intent(c,ReminderAlarmReceiver::class.java).setAction("io.github.qiubai10086.chazhi.REMINDER").setData(Uri.parse("chazhi://alarm/${f.key(account)}/${f.key(rows.getJSONObject(i).getString("key"))}"))
            PendingIntent.getBroadcast(c,0,intent,PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)?.let{context.getSystemService(AlarmManager::class.java).cancel(it);it.cancel()}
        }
        val targets=f.meta().optJSONObject("targets")?:JSONObject();for(token in targets.keys())context.getSystemService(NotificationManager::class.java).cancel(token.hashCode())
        c.storage.clear();JSObject().put("cleared",true)
    }
    // Keep first-query snapshots empty without touching preferences or the real account.
    private fun ReminderFiles.forgetSnapshotForFixture(){for(kind in listOf("timetable","exams","rooms"))write(account,kind,JSONObject().put("term","uninitialized").put("generation",-1).put("data",JSONObject().put("courses",JSONArray()).put("exams",JSONArray())).put("config",samples().config))}
    companion object {
        const val account="s4-isolated-reminders"
        private val accountHash=MessageDigest.getInstance("SHA-256").digest(account.toByteArray()).joinToString(""){"%02x".format(it)}
        @JvmStatic fun contextForIntent(c:Context,intent:Intent?):Context {
            val scope=S4FixtureContext(c)
            // Even an already-dispatched alarm/tap after clear stays out of real storage.
            if(intent?.data?.host=="alarm"&&intent.data?.pathSegments?.firstOrNull()==accountHash)return scope
            if(intent?.getBooleanExtra("s4ReminderFixture",false)==true)return scope
            if(!scope.storage.noBackup.exists())return c
            val token=intent?.getStringExtra("reminderToken")?:return c
            return if(ReminderFiles(scope).meta().optJSONObject("targets")?.has(token)==true)scope else c
        }
        @JvmStatic fun markTap(c:Context,intent:Intent){if(c is S4FixtureContext)intent.putExtra("s4ReminderFixture",true)}
        @JvmStatic fun onScheduled(c:Context,event:Any,exact:Boolean){if(c !is S4FixtureContext)return;val e=event as ReminderEvent;val f=ReminderFiles(c);val meta=f.meta();val rows=meta.optJSONObject("scheduled")?:JSONObject();rows.put(e.key,JSONObject().put("at",e.at).put("exact",exact));f.meta(meta.put("scheduled",rows))}
        @JvmStatic fun onDelivered(c:Context,event:Any){if(c !is S4FixtureContext)return;val e=event as ReminderEvent;val f=ReminderFiles(c);val meta=f.meta();val rows=meta.optJSONArray("delivered")?:JSONArray();rows.put(JSONObject().put("key",e.key).put("at",e.at).put("receivedAt",System.currentTimeMillis()).put("channel",e.channel));f.meta(meta.put("delivered",rows))}
    }
    @PluginMethod fun postN5(call:PluginCall) {
        val date=LocalDate.now().plusDays(1).toString()
        val rooms=JSONArray().put(JSONObject().put("code","s4-room-a").put("name","示例楼-A1203")).put(JSONObject().put("code","s4-room-b").put("name","示例楼-C1204"))
        val periods=JSONObject();for(p in 1..12)periods.put("$p",JSONObject().put("complete",true).put("rooms",rooms))
        val summary=requireNotNull(RoomSummary.text(JSONObject().put("complete",true).put("fullDay",true).put("periods",periods),ReminderPreferences.defaults().put("favorites",rooms),date,"示例楼",true))
        val intent=Intent(context,MainActivity::class.java).setAction(Intent.ACTION_VIEW).setData(Uri.parse("chazhi://s4/n5")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        val tap=PendingIntent.getActivity(context,48102,intent,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val manager=context.getSystemService(NotificationManager::class.java)
        if(!manager.areNotificationsEnabled()){call.reject("通知未授权；本轮不修改设置");return}
        val notification=NotificationCompat.Builder(context,"chazhi-rooms").setSmallIcon(R.drawable.chazhi_notification).setContentTitle("【虚构测试】空教室摘要").setContentText(summary.lines.first()).setStyle(NotificationCompat.BigTextStyle().bigText(summary.lines.joinToString("\n"))).setContentIntent(tap).setAutoCancel(true).build()
        manager.notify(48102,notification);call.resolve(JSObject().put("lines",summary.lines.size))
    }
    @PluginMethod fun clear(call:PluginCall){context.getSystemService(NotificationManager::class.java).cancel(48102);call.resolve()}
}

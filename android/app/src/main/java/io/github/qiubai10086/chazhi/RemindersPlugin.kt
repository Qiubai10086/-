package io.github.qiubai10086.chazhi

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PermissionState
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.util.concurrent.Executors

@CapacitorPlugin(name="Reminders",permissions=[Permission(alias="notifications",strings=[Manifest.permission.POST_NOTIFICATIONS])])
class RemindersPlugin:Plugin() {
    private val executor=Executors.newSingleThreadExecutor()
    private fun allowed()=context.getSystemService(NotificationManager::class.java).areNotificationsEnabled()&&
        (Build.VERSION.SDK_INT<33||getPermissionState("notifications")==PermissionState.GRANTED)
    private fun state():JSObject=synchronized(ReminderState.lock) {
        val files=ReminderFiles(context);val meta=files.meta();val account=meta.optString("account","");val permitted=allowed()
        val preferences=if(account.isNotBlank())files.preferences(account)else ReminderPreferences.defaults()
        val seen=meta.optJSONArray("defaultsHintsSeen")?:org.json.JSONArray()
        val pending=org.json.JSONArray();if(permitted)for(group in listOf("timetable","exams","classrooms"))if((0 until seen.length()).none{seen.getString(it)==group})pending.put(group)
        JSObject().put("account",account).put("permission",permitted).put("asked",meta.optBoolean("permissionAsked")).put("defaultsHintPending",pending)
            .put("versionName",BuildConfig.VERSION_NAME).put("versionCode",BuildConfig.VERSION_CODE)
            .put("preferences",preferences).put("effective",ReminderPreferences.effective(preferences,permitted))
    }
    private fun perform(call:PluginCall,fn:()->JSObject){executor.execute {try{call.resolve(synchronized(ReminderState.lock){fn()})}catch(_:Exception){call.reject("无法读取本机提醒设置","REMINDERS_UNAVAILABLE")}}}
    @PluginMethod fun state(call:PluginCall)=perform(call){ReminderCenter.replan(context);state()}
    @PluginMethod fun acknowledgeDefaults(call:PluginCall)=perform(call){
        val groups=requireNotNull(call.getArray("groups"));val files=ReminderFiles(context);val meta=files.meta();val seen=meta.optJSONArray("defaultsHintsSeen")?:org.json.JSONArray()
        for(i in 0 until groups.length()){val group=groups.getString(i);require(group in listOf("timetable","exams","classrooms"));if((0 until seen.length()).none{seen.getString(it)==group})seen.put(group)}
        files.meta(meta.put("defaultsHintsSeen",seen));state()
    }
    @PluginMethod fun activate(call:PluginCall)=perform(call){
        val account=requireNotNull(call.getString("account"));require(account.isNotBlank()&&account.length<=200)
        ReminderCenter.activate(context,account);state()
    }
    @PluginMethod fun deactivate(call:PluginCall)=perform(call){
        ReminderCenter.deactivate(context,requireNotNull(call.getString("account")));state()
    }
    @PluginMethod fun update(call:PluginCall)=perform(call){
        val files=ReminderFiles(context);val account=files.meta().optString("account");require(account.isNotBlank())
        call.getString("account")?.let{require(it==account)}
        val key=requireNotNull(call.getString("key"));val value=call.data.opt("value")
        files.write(account,"prefs",ReminderPreferences.update(files.preferences(account),key,value));ReminderCenter.replan(context);state()
    }
    @PluginMethod fun record(call:PluginCall)=perform(call){
        ReminderCenter.record(context,requireNotNull(call.getString("account")),requireNotNull(call.getString("kind")),requireNotNull(call.getObject("config")),requireNotNull(call.getObject("data")));JSObject().put("ok",true)
    }
    @PluginMethod fun consumeTap(call:PluginCall)=perform(call){JSObject().put("target",ReminderCenter.consumeTap(context)?:org.json.JSONObject.NULL)}
    @PluginMethod fun commitRefresh(call:PluginCall)=perform(call){ReminderCenter.commitRefresh(context);JSObject().put("ok",true)}
    @PluginMethod fun requestNotifications(call:PluginCall) {
        synchronized(ReminderState.lock){val files=ReminderFiles(context);files.meta(files.meta().put("permissionAsked",true))}
        if(Build.VERSION.SDK_INT>=33&&!allowed())requestPermissionForAlias("notifications",call,"notificationsResult")else call.resolve(state())
    }
    @PermissionCallback private fun notificationsResult(call:PluginCall){executor.execute{ReminderCenter.replan(context);call.resolve(state())}}
    @PluginMethod fun openSettings(call:PluginCall) {
        val notification=call.getBoolean("notifications",true)==true
        val intent=if(notification)Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,context.packageName)
            else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+context.packageName))
        activity.startActivity(intent);call.resolve()
    }
    private fun powerManager() = context.getSystemService(PowerManager::class.java)
    private fun appUri() = Uri.parse("package:" + context.packageName)
    private fun appDetails() = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, appUri())
    private fun brand() = ReminderBrand.from(Build.MANUFACTURER)
    private fun guide(meta: org.json.JSONObject) = JSObject()
        .put("brand", brand().id)
        .put("battery", powerManager().isIgnoringBatteryOptimizations(context.packageName))
        .put("notifications", allowed())
        .put("exact", ReminderCenter.canScheduleExactly(context))
        .put("autoStart", meta.optBoolean("guideAutoStart"))
        .put("lockTask", meta.optBoolean("guideLockTask"))
        .put("configured", meta.optBoolean("guideConfigured"))

    @PluginMethod fun guideStatus(call: PluginCall) = perform(call) { guide(ReminderFiles(context).meta()) }

    @PluginMethod fun takeGuide(call: PluginCall) = perform(call) {
        val files = ReminderFiles(context)
        val meta = files.meta()
        val account = meta.optString("account")
        val enabled = account.isNotBlank() && allowed() &&
            ReminderPreferences.effective(files.preferences(account), true).let { flags ->
                listOf("classes", "classChanges", "tomorrow", "examNew", "examChanges", "examBefore", "examStudy", "roomSummary")
                    .any { flags.optBoolean(it) }
            }
        val show = enabled && !meta.optBoolean("guideShown")
        if (show) files.meta(meta.put("guideShown", true))
        guide(meta).put("show", show)
    }

    @PluginMethod fun confirmGuideStep(call: PluginCall) = perform(call) {
        val key = when (call.getString("step")) {
            "autoStart" -> "guideAutoStart"
            "lockTask" -> "guideLockTask"
            "configured" -> "guideConfigured"
            else -> error("Unknown reminder guide step")
        }
        val files = ReminderFiles(context)
        val done=call.getBoolean("done",true)==true
        val meta=files.meta().put(key,done)
        if(key=="guideConfigured"){
            if(done)meta.put("guideConfiguredAt",System.currentTimeMillis())else meta.remove("guideConfiguredAt")
        }
        files.meta(meta)
        guide(meta)
    }

    private fun launch(intent: Intent): Boolean = try {
        activity.startActivity(intent)
        true
    } catch (_: ActivityNotFoundException) {
        false
    } catch (_: SecurityException) {
        false
    }

    @PluginMethod fun openGuideSettings(call: PluginCall) {
        val destination = when (call.getString("step")) {
            "autoStart" -> openAutoStartSettings(brand(), { target ->
                launch(Intent().setClassName(target.packageName, target.activityName))
            }, { launch(appDetails()) })
            "battery", "notifications", "exact" -> {
                val intent = when (call.getString("step")) {
                    "battery" -> Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, appUri())
                    "notifications" -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                    else -> Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, appUri())
                }
                when {
                    launch(intent) -> SettingsDestination.BRAND
                    launch(appDetails()) -> SettingsDestination.APP_DETAILS
                    else -> SettingsDestination.UNAVAILABLE
                }
            }
            else -> { call.reject("无法打开这项设置"); return }
        }
        call.resolve(JSObject().put("destination", destination.name.lowercase(java.util.Locale.ROOT)))
    }

    @PluginMethod fun sendGuideTest(call: PluginCall) = perform(call) {
        check(allowed())
        JSObject().put("exact", ReminderCenter.scheduleGuideTest(context))
    }
    override fun handleOnNewIntent(intent:Intent){notifyListeners("tapReady",JSObject(),true)}
    override fun handleOnDestroy(){executor.shutdown();super.handleOnDestroy()}
}

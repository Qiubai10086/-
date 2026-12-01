package io.github.qiubai10086.chazhi

import android.app.*
import android.content.*
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.Executors

/** All alarm contents stay in private no-backup storage. Intent identities contain hashes only. */
internal object ReminderCenter {
    private val executor=Executors.newSingleThreadExecutor()
    fun async(work:()->Unit)=executor.execute(work)
    private fun alarms(c:Context)=c.getSystemService(AlarmManager::class.java)
    private fun notifications(c:Context)=c.getSystemService(NotificationManager::class.java)
    fun permitted(c:Context)=notifications(c).areNotificationsEnabled()
    fun canScheduleExactly(c: Context) = Build.VERSION.SDK_INT < 31 || alarms(c).canScheduleExactAlarms()
    // Constant-false in clean APKs; test implementation/classes are a separate source set.
    internal fun intentContext(c:Context,intent:Intent?):Context = if(BuildConfig.S4_TEST_TOOLS)
        Class.forName("io.github.qiubai10086.chazhi.S4ToolsPlugin").getMethod("contextForIntent",Context::class.java,Intent::class.java).invoke(null,c,intent) as Context else c
    private val channels=mapOf("class" to "上课提醒","change" to "调课换教室","exam" to "考试提醒","exam-new" to "有新考试","grade-new" to "出分提醒","exam-change" to "考试时间地点变动","tomorrow" to "明日预告","rooms" to "空教室摘要")
    internal const val GUIDE_TEST_ACTION = "io.github.qiubai10086.chazhi.GUIDE_TEST"
    private const val GUIDE_TEST_CHANNEL = "chazhi-guide-test"

    private fun schedule(c: Context, at: Long, intent: PendingIntent): Boolean {
        if (canScheduleExactly(c)) {
            try {
                alarms(c).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
                return true
            } catch (_: SecurityException) { /* Permission can change after the check. */ }
        }
        alarms(c).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
        return false
    }

    fun scheduleGuideTest(c: Context): Boolean {
        val intent = Intent(c, ReminderAlarmReceiver::class.java).setAction(GUIDE_TEST_ACTION)
        val pending = PendingIntent.getBroadcast(c, 0, intent, PendingIntent.FLAG_IMMUTABLE)
        return schedule(c, System.currentTimeMillis() + 10_000, pending)
    }

    fun deliverGuideTest(c: Context) {
        if (!permitted(c)) return
        if (Build.VERSION.SDK_INT >= 26) {
            notifications(c).createNotificationChannel(NotificationChannel(
                GUIDE_TEST_CHANNEL, "测试提醒", NotificationManager.IMPORTANCE_DEFAULT
            ))
        }
        val notification = NotificationCompat.Builder(c, GUIDE_TEST_CHANNEL)
            .setSmallIcon(R.drawable.chazhi_notification)
            .setContentTitle("查之测试提醒")
            .setContentText("如果你收到这条消息，通知已能送达。")
            .setDefaults(Notification.DEFAULT_SOUND)
            .setAutoCancel(true)
            .build()
        try { notifications(c).notify("guide-test", 1, notification) } catch (_: SecurityException) {}
    }
    private fun pending(c:Context,a:String,key:String):PendingIntent {
        val files=ReminderFiles(c);val intent=Intent(c,ReminderAlarmReceiver::class.java).setAction("io.github.qiubai10086.chazhi.REMINDER")
            .setData(Uri.parse("chazhi://alarm/${files.key(a)}/${files.key(key)}")).putExtra("key",key)
        return PendingIntent.getBroadcast(c,0,intent,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    private fun stored(c:Context,a:String)=ReminderFiles(c).read(a,"schedule")?.optJSONArray("events")?:JSONArray()
    private fun cancelStored(c:Context,a:String){val rows=stored(c,a);for(i in 0 until rows.length())alarms(c).cancel(pending(c,a,rows.getJSONObject(i).getString("key")))}
    fun activate(c:Context,a:String)=synchronized(ReminderState.lock){
        val f=ReminderFiles(c);val meta=f.meta();val old=meta.optString("account")
        if(old!=a){if(old.isNotBlank()){cancelStored(c,old);RoomSummaryJobs.cancel(c,old);f.write(old,"pending",JSONObject())};notifications(c).cancelAll();meta.put("generation",meta.optLong("generation")+1);meta.remove("tap");meta.remove("targets")}
        f.preferences(a);f.meta(meta.put("account",a));replan(c)
    }
    fun deactivate(c:Context,a:String,forget:Boolean=false)=synchronized(ReminderState.lock){
        cancelStored(c,a);RoomSummaryJobs.cancel(c,a);val f=ReminderFiles(c);f.write(a,"schedule",JSONObject().put("events",JSONArray()));f.write(a,"pending",JSONObject())
        val meta=f.meta();if(meta.optString("account")==a){meta.remove("targets");f.meta(meta.put("account","").removeTap());notifications(c).cancelAll()};if(forget)f.forget(a)
    }
    private fun JSONObject.removeTap():JSONObject{remove("tap");return this}
    fun record(c:Context,a:String,kind:String,config:JSONObject,data:JSONObject)=synchronized(ReminderState.lock){
        require(kind in listOf("timetable","exams","rooms","grades"));val f=ReminderFiles(c);val meta=f.meta();if(meta.optString("account")!=a)return@synchronized
        require(data.optBoolean("complete"))
        if(kind=="grades"){
            val old=f.read(a,"grades")
            val next=runCatching{Instant.parse(data.getString("checkedAt"))}.getOrNull()?:return@synchronized
            if(old==null||runCatching{Instant.parse(old.getString("checkedAt"))<next}.getOrDefault(true))f.write(a,"grades",data)
            return@synchronized
        }
        val previous=f.read(a,kind);val term=config.getJSONObject("defaults").let {it.getString("xnm")+"|"+it.getString("xqm")}
        val snapshot=JSONObject().put("config",config).put("data",data).put("term",term).put("generation",meta.optLong("generation"))
        if(kind!="rooms"&&!ReminderPlan.compareAllowed(previous,snapshot))f.read(a,"pending")?.let{f.write(a,"pending",ReminderChanges.resetBaseline(it,kind))}
        if(kind!="rooms"&&permitted(c)){
            val now=System.currentTimeMillis();val changes=ReminderChanges.collect(kind,previous,snapshot,f.preferences(a),now)
            if(changes.isNotEmpty())f.write(a,"pending",ReminderChanges.stage(f.read(a,"pending")?:JSONObject(),changes,now,ZoneId.systemDefault()))
        }
        f.write(a,kind,snapshot);replan(c)
    }
    fun gradeBaseline(c:Context,a:String):JSONObject?=synchronized(ReminderState.lock){ReminderFiles(c).read(a,"grades")}
    fun recordBackgroundGrades(c:Context,a:String,term:GradeTerm,data:JSONObject)=synchronized(ReminderState.lock){
        val f=ReminderFiles(c)
        if(f.meta().optString("account")!=a)return@synchronized
        val previous=f.read(a,"grades")
        val now=Instant.now()
        val snapshot=GradePolling.withTerm(previous,term,data,now,GradePolling.term(previous,term)!=null)
        val count=GradePolling.freshCount(snapshot,term)
        f.write(a,"grades",snapshot)
        if(count>0&&permitted(c)&&f.preferences(a).optBoolean("gradeNew")){
            val pending=f.read(a,"pending")?:JSONObject()
            val total=pending.optInt("gradeCount")+count
            f.write(a,"pending",pending.put("gradeCount",total))
        }
    }
    fun recordMakeups(c:Context,a:String,rows:List<JSONObject>)=synchronized(ReminderState.lock){
        val f=ReminderFiles(c)
        if(f.meta().optString("account")!=a||!permitted(c)||!f.preferences(a).optBoolean("examNew"))return@synchronized
        val changes=rows.map{row->ReminderChange("examNew","新考试 · ${row.getString("name")}","${row.optString("time")} · ${row.optString("location")}".trimEnd(' ','·'))}
        val pending=f.read(a,"pending")?:JSONObject()
        f.write(a,"pending",ReminderChanges.stage(pending,changes,System.currentTimeMillis(),ZoneId.systemDefault()))
    }
    fun replan(c:Context)=synchronized(ReminderState.lock){
        val f=ReminderFiles(c);val a=f.meta().optString("account");if(a.isBlank())return@synchronized
        cancelStored(c,a);val now=System.currentTimeMillis();val p=f.preferences(a);val events=if(permitted(c))ReminderPlan.fixed(p,f.read(a,"timetable"),f.read(a,"exams"),now,ZoneId.systemDefault()).toMutableList()else mutableListOf()
        // Preserve any already queued digest from the previous version until delivered.
        val change=f.read(a,"pending");if(permitted(c)&&change?.optBoolean("ready")==true&&change.optJSONArray("messages")?.length()?.let{it>0}==true){val view=change.getString("view");if(p.optBoolean(if(view=="timetable")"classChanges" else "examChanges"))events.add(ReminderEvent("changes",if(view=="timetable")"change"else"exam-change",maxOf(now+1000,change.getLong("at")),"学校安排有更新",(0 until change.getJSONArray("messages").length()).map {change.getJSONArray("messages").getString(it)}.distinct().joinToString("\n"),JSONObject().put("view",view)))}
        if(permitted(c)){
            events.addAll(ReminderChanges.events(change,p,now))
            val count=change?.optInt("gradeCount")?:0
            if(p.optBoolean("gradeNew")&&count>0)events.add(ReminderEvent("grades","grade-new",now+1000,"有 $count 门新出分","",JSONObject().put("view","exams")))
        }
        val room=change?.optJSONObject("roomEvent");if(permitted(c)&&p.optBoolean("roomSummary")&&(!p.optBoolean("favoritesOnly")||p.getJSONArray("favorites").length()>0)&&room!=null)events.add(ReminderEvent.from(room).copy(at=maxOf(now+1000,room.getLong("at"))))
        val rows=JSONArray();for(e in events){rows.put(e.json());val pi=pending(c,a,e.key)
            // APK distribution: USE_EXACT_ALARM. Before Play distribution switch to
            // SCHEDULE_EXACT_ALARM with a user-facing permission guide.
            val exact=schedule(c,e.at,pi)
            if(BuildConfig.S4_TEST_TOOLS)Class.forName("io.github.qiubai10086.chazhi.S4ToolsPlugin").getMethod("onScheduled",Context::class.java,Any::class.java,Boolean::class.javaPrimitiveType).invoke(null,c,e,exact)
        };f.write(a,"schedule",JSONObject().put("events",rows));RoomSummaryJobs.configure(c,a)
    }
    fun deliver(c:Context,key:String,accountHash:String)=synchronized(ReminderState.lock){
        val f=ReminderFiles(c);val a=f.meta().optString("account");if(a.isBlank()||f.key(a)!=accountHash||!permitted(c))return@synchronized
        val rows=stored(c,a);val index=(0 until rows.length()).find {rows.getJSONObject(it).getString("key")==key}?:return@synchronized
        val e=ReminderEvent.from(rows.getJSONObject(index));if(e.at>System.currentTimeMillis()+1000)return@synchronized
        if(Build.VERSION.SDK_INT>=26)for((id,title)in channels)notifications(c).createNotificationChannel(NotificationChannel("chazhi-$id",title,NotificationManager.IMPORTANCE_DEFAULT))
        val token=f.key("${e.key}|${e.at}");val taps=f.meta().optJSONObject("targets")?:JSONObject();taps.put(token,JSONObject().put("account",a).put("target",e.target));while(taps.length()>64)taps.remove(taps.keys().next());f.meta(f.meta().put("targets",taps))
        val intent=Intent(c,MainActivity::class.java).setAction("io.github.qiubai10086.chazhi.OPEN_REMINDER").setData(Uri.parse("chazhi://notification/$token")).putExtra("reminderToken",token).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        if(BuildConfig.S4_TEST_TOOLS)Class.forName("io.github.qiubai10086.chazhi.S4ToolsPlugin").getMethod("markTap",Context::class.java,Intent::class.java).invoke(null,c,intent)
        val tap=PendingIntent.getActivity(c,0,intent,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n=NotificationCompat.Builder(c,"chazhi-${e.channel}").setSmallIcon(io.github.qiubai10086.chazhi.R.drawable.chazhi_notification).setContentTitle(e.title).setContentText(e.body.lineSequence().firstOrNull()).setStyle(NotificationCompat.BigTextStyle().bigText(e.body)).setContentIntent(tap).setAutoCancel(true).build()
        try{notifications(c).notify(token.hashCode(),n)}catch(_:SecurityException){return@synchronized}
        if(BuildConfig.S4_TEST_TOOLS)Class.forName("io.github.qiubai10086.chazhi.S4ToolsPlugin").getMethod("onDelivered",Context::class.java,Any::class.java).invoke(null,c,e)
        rows.remove(index);f.write(a,"schedule",JSONObject().put("events",rows));val p=f.read(a,"pending")?:JSONObject();if(key=="changes")for(k in listOf("messages","ready","view","at"))p.remove(k);if(key.startsWith("digest:"))p.optJSONObject("digests")?.remove(key.removePrefix("digest:"));if(e.channel=="rooms")p.remove("roomEvent");if(key=="grades")p.remove("gradeCount");f.write(a,"pending",p)
    }
    fun receiveTap(base:Context,intent:Intent?)=synchronized(ReminderState.lock){
        val c=intentContext(base,intent)
        val token=intent?.getStringExtra("reminderToken")?:return@synchronized;intent.removeExtra("reminderToken");val f=ReminderFiles(c);val meta=f.meta();val target=meta.optJSONObject("targets")?.optJSONObject(token)?:return@synchronized
        if(target.optString("account")==meta.optString("account"))f.meta(meta.put("tap",target))
    }
    fun commitRefresh(c:Context)=synchronized(ReminderState.lock){val f=ReminderFiles(c);val a=f.meta().optString("account");if(a.isNotBlank()){f.read(a,"pending")?.let{f.write(a,"pending",ReminderChanges.ready(it))};replan(c)}}
    fun summary(c:Context,a:String,event:ReminderEvent)=synchronized(ReminderState.lock){val f=ReminderFiles(c);if(f.meta().optString("account")==a){val p=f.read(a,"pending")?:JSONObject();f.write(a,"pending",p.put("roomEvent",event.json()));replan(c)}}
    fun consumeTap(c:Context):JSONObject?=synchronized(ReminderState.lock){val f=ReminderFiles(c);val meta=f.meta();val tap=meta.optJSONObject("tap");f.meta(meta.removeTap());if(tap?.optString("account")==meta.optString("account"))tap?.optJSONObject("target")else null}
}
class ReminderAlarmReceiver: BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        ReminderCenter.async {
            try {
                if (intent.action == ReminderCenter.GUIDE_TEST_ACTION) ReminderCenter.deliverGuideTest(context)
                else intent.getStringExtra("key")?.let {
                    ReminderCenter.deliver(ReminderCenter.intentContext(context, intent), it, intent.data?.pathSegments?.firstOrNull().orEmpty())
                }
            } catch (_: Exception) { /* Next refresh replans; keep the log free of private data. */ }
            finally { pending.finish() }
        }
    }
}
class ReminderSystemReceiver:BroadcastReceiver(){override fun onReceive(context:Context,intent:Intent){val pending=goAsync();ReminderCenter.async {try{ReminderCenter.replan(context)}catch(_:Exception){/* Retain snapshots for next foreground replan, never log private data. */}finally{pending.finish()}}}}

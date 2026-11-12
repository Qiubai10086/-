package io.github.qiubai10086.chazhi

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat
import com.getcapacitor.*
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.*
import java.time.LocalDate

/** Compiled only with CHAZHI_S4_TEST_TOOLS=1. No real account/store access. */
@CapacitorPlugin(name="S4Tools")
class S4ToolsPlugin:Plugin() {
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

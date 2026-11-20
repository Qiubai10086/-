package io.github.qiubai10086.chazhi

import org.json.JSONArray
import org.json.JSONObject
import java.time.ZoneId

internal data class ReminderChange(val kind:String,val title:String,val body:String)
/** Independent digests; the existing query snapshots remain the only data source. */
internal object ReminderChanges {
    val channels=mapOf("classChanges" to "change","examNew" to "exam-new","examChanges" to "exam-change")
    fun resetBaseline(pending:JSONObject,kind:String):JSONObject {
        val keys=if(kind=="timetable")listOf("classChanges")else listOf("examNew","examChanges")
        for(key in keys)pending.optJSONObject("digests")?.remove(key)
        if(pending.optString("view")==if(kind=="timetable")"timetable"else"exams")for(key in listOf("messages","ready","view","at"))pending.remove(key)
        return pending
    }
    fun collect(kind:String,previous:JSONObject?,next:JSONObject,p:JSONObject,now:Long):List<ReminderChange> {
        if(!ReminderPlan.compareAllowed(previous,next))return emptyList()
        if(kind=="timetable")return if(p.optBoolean("classChanges"))ReminderPlan.changes(ReminderPlan.courses(previous,now),ReminderPlan.courses(next,now),now).map{ReminderChange("classChanges","学校安排有更新",it)}else emptyList()
        if(kind!="exams")return emptyList()
        val out=mutableListOf<ReminderChange>()
        fun rows(snapshot:JSONObject):List<JSONObject> {val a=snapshot.getJSONObject("data").getJSONArray("exams");return (0 until a.length()).map{a.getJSONObject(it)}}
        fun key(row:JSONObject)=row.getString("name")+"|"+row.optString("kind")
        val before=rows(requireNotNull(previous)).map(::key).toSet()
        if(p.optBoolean("examNew"))for(row in rows(next))if(key(row) !in before){
            val time=row.optString("time").trim();val place=row.optString("location").trim()
            val detail=if(time.isBlank()||place.isBlank()||time.contains("待"))"时间地点待定"else "$time · $place"
            out.add(ReminderChange("examNew","新考试 · ${row.getString("name")}",detail))
        }
        if(p.optBoolean("examChanges")){
            val oldScheduled=ReminderPlan.exams(previous,now);val scheduled=ReminderPlan.exams(next,now)
            out.addAll(ReminderPlan.changes(oldScheduled,scheduled,now).filterNot{it.startsWith("新增 ")}.map{ReminderChange("examChanges","考试时间地点有变动",it)})
            val oldRows=rows(previous).associateBy(::key)
            for(row in rows(next)){val old=oldRows[key(row)]?:continue
                // Publishing a previously pending time/location is an update to
                // an existing exam, never a new-exam alert.
                if((old.optString("time")!=row.optString("time")||old.optString("location")!=row.optString("location"))&&(oldScheduled.none{it.key==key(row)}||scheduled.none{it.key==key(row)}))out.add(ReminderChange("examChanges","考试时间地点有变动","变动 ${row.getString("name")} · ${row.optString("time").ifBlank{"时间待定"}} · ${row.optString("location").ifBlank{"地点待定"}}"))
            }
        }
        return out
    }
    fun stage(pending:JSONObject,changes:List<ReminderChange>,now:Long,zone:ZoneId):JSONObject {
        val digests=pending.optJSONObject("digests")?:JSONObject()
        for((kind,items) in changes.groupBy{it.kind}){
            val group=digests.optJSONObject(kind)?:JSONObject();val messages=group.optJSONArray("messages")?:JSONArray()
            for(item in items)messages.put(JSONObject().put("title",item.title).put("body",item.body))
            digests.put(kind,group.put("messages",messages).put("ready",false).put("at",ReminderPlan.quietDelivery(now,zone)))
        };return pending.put("digests",digests)
    }
    fun ready(pending:JSONObject):JSONObject {pending.optJSONObject("digests")?.let {groups->for(key in groups.keys())groups.getJSONObject(key).put("ready",true)};return pending.put("ready",true)}
    fun events(pending:JSONObject?,p:JSONObject,now:Long):List<ReminderEvent> {
        val groups=pending?.optJSONObject("digests")?:return emptyList();val out=mutableListOf<ReminderEvent>()
        for((kind,channel) in channels){val group=groups.optJSONObject(kind)?:continue;if(!p.optBoolean(kind)||!group.optBoolean("ready"))continue
            val a=group.optJSONArray("messages")?:continue;val items=(0 until a.length()).map{a.getJSONObject(it)}.distinctBy{it.getString("title")+"|"+it.getString("body")};if(items.isEmpty())continue
            val title=if(items.size==1)items.single().getString("title")else if(kind=="examNew")"有 ${items.size} 场新考试"else items.first().getString("title")
            val body=if(items.size==1)items.single().getString("body")else items.joinToString("\n"){if(kind=="examNew")it.getString("title")+"\n"+it.getString("body")else it.getString("body")}
            out.add(ReminderEvent("digest:$kind",channel,maxOf(now+1000,group.getLong("at")),title,body,JSONObject().put("view",if(kind=="classChanges")"timetable"else"exams")))
        };return out
    }
}

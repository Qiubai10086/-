package io.github.qiubai10086.chazhi

import org.json.JSONArray
import org.json.JSONObject
import java.time.*

internal data class RoomSummaryText(val title:String,val lines:List<String>,val total:Int,val allDay:Int,val bestPeriods:List<Int>,val bestCount:Int,val target:JSONObject)
internal object RoomSummary {
    fun targetDate(delivery:ZonedDateTime)=delivery.toLocalDate().plusDays(if(delivery.hour>=18)1 else 0)
    fun nextDelivery(now:Long,time:String,zone:ZoneId):ZonedDateTime {val current=Instant.ofEpochMilli(now).atZone(zone);var delivery=current.toLocalDate().atTime(LocalTime.parse(time)).atZone(zone);if(delivery.toInstant().toEpochMilli()<=now)delivery=delivery.plusDays(1);return delivery}
    fun cacheHit(snapshot:JSONObject?,date:String,building:String,now:Long):Boolean {
        if(snapshot?.optJSONObject("config")?.optString("date")!=date||snapshot.optJSONObject("config")?.optString("building")!=building)return false
        val day=snapshot.optJSONObject("data")?:return false;val checked=try{Instant.parse(day.getString("completedAt")).toEpochMilli()}catch(_:Exception){return false}
        return now>=checked&&now-checked<=2*3600000L&&complete(day)
    }
    fun complete(day:JSONObject):Boolean=day.optBoolean("complete")&&day.optBoolean("fullDay")&&(1..12).all {day.optJSONObject("periods")?.optJSONObject("$it")?.let{p->p.optBoolean("complete")&&p.optJSONArray("rooms")!=null}==true}
    private val emptyRoomSuffix=Regex("""[（(][\s\p{Z}\u200B-\u200D\uFEFF]*(?:智慧教室)?[\s\p{Z}\u200B-\u200D\uFEFF]*[）)]""")
    private val roomEnd=Regex("""[\s\p{Z}·‐‑‒–—―−－-]+$""")
    private fun cleanRoomName(name:String)=name.replace(emptyRoomSuffix,"").replace(roomEnd,"")
    private fun spans(periods:List<Int>):List<String> {val out=mutableListOf<String>();var i=0;while(i<periods.size){val start=periods[i];var end=start;while(i+1<periods.size&&periods[i+1]==end+1){i++;end=periods[i]};out.add(if(start==end)"$start"else"$start–$end");i++};return out}
    fun text(day:JSONObject,preferences:JSONObject,date:String,building:String,tomorrow:Boolean,fitsLine:(String)->Boolean={true}):RoomSummaryText? {
        require(complete(day));val favorites=preferences.getJSONArray("favorites");if(preferences.optBoolean("favoritesOnly")&&favorites.length()==0)return null
        val rooms=linkedMapOf<String,JSONObject>();val free=(1..12).map {p->val a=day.getJSONObject("periods").getJSONObject("$p").getJSONArray("rooms");(0 until a.length()).map {a.getJSONObject(it)}.onEach{rooms[it.getString("code")]=it}.map{it.getString("code")}.toSet()}
        val favoriteCodes=(0 until favorites.length()).map{favorites.getJSONObject(it).getString("code")};val considered=if(preferences.optBoolean("favoritesOnly"))rooms.keys.intersect(favoriteCodes.toSet())else rooms.keys
        val counts=free.map{it.intersect(considered).size};val best=counts.maxOrNull()?:0;val bestPeriods=counts.indices.filter{counts[it]==best&&best>0}.map{it+1};val allDay=free.reduce{a,b->a.intersect(b)}.intersect(considered).size
        val available=favoriteCodes.filter{it in rooms};val whenText=if(tomorrow)"明天"else"今天";val total=considered.size
        val first=if(preferences.optBoolean("favoritesOnly"))"常用 ${available.size}/${favorites.length()} 间有空"else "$whenText $total 间空闲"+(if(favorites.length()>0)" · 常用 ${available.size}/${favorites.length()} 间有空"else"")
        val lines=mutableListOf(first)
        fun roomLine(code:String):String {val favorite=(0 until favorites.length()).map{favorites.getJSONObject(it)}.first{it.getString("code")==code};val name=rooms[code]?.optString("name")?.takeIf{it.isNotBlank()}?:favorite.getString("name");val ranges=spans(free.indices.filter{code in free[it]}.map{it+1});return "${cleanRoomName(name)} · "+if(ranges.size>3)"空闲 ${ranges.size} 段"else"第 ${ranges.joinToString("、")} 节"}
        if(favorites.length()>0){if(available.isEmpty())lines.add("常用教室都没空闲时段")else{lines.add(roomLine(available[0]));if(available.size==2)lines.add(roomLine(available[1]))else if(available.size>2){val second=roomLine(available[1])+" · 另 ${available.size-2} 间，点开查看";lines.add(if(fitsLine(second))second else "另 ${available.size-1} 间，点开查看")}}}
        return RoomSummaryText("$whenText $building · $total 间教室有空",lines,total,allDay,bestPeriods,best,JSONObject().put("view","classrooms").put("date",date).put("favoritesOnly",favorites.length()>0))
    }
}

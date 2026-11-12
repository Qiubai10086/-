package io.github.qiubai10086.chazhi

import org.json.JSONArray
import org.json.JSONObject

internal object ReminderPreferences {
    val switches=listOf("classes","classChanges","tomorrow","examNew","examChanges","examDayBefore","examLead","examStudy","roomSummary")
    fun defaults()=JSONObject().put("schema",1)
        .put("classes",true).put("classLead",15).put("firstOnly",false).put("classChanges",true).put("tomorrow",false)
        .put("examNew",true).put("examChanges",true).put("examDayBefore",true).put("examLead",true).put("examLeadMinutes",60).put("examStudy",false)
        .put("roomSummary",false).put("roomTime","07:30").put("favoritesOnly",false).put("favorites",JSONArray())
    fun withDefaults(saved:JSONObject)=defaults().apply{for(key in saved.keys())put(key,saved.get(key))}
    fun update(current:JSONObject,key:String,value:Any?):JSONObject {
        val out=JSONObject(current.toString())
        when(key) {
            in switches,"firstOnly","favoritesOnly" -> require(value is Boolean)
            "classLead" -> require(value is Number&&value.toDouble()==value.toInt().toDouble()&&value.toInt() in listOf(5,10,15,20,30))
            "examLeadMinutes" -> require(value is Number&&value.toDouble()==value.toInt().toDouble()&&value.toInt() in listOf(30,60,90))
            "roomTime" -> require(value is String&&Regex("(?:[01][0-9]|2[0-3]):[0-5][0-9]").matches(value))
            "favorites" -> {
                require(value is JSONArray&&value.length()<=8);val seen=mutableSetOf<String>()
                for(i in 0 until value.length()) {val room=value.getJSONObject(i);val code=room.getString("code");val name=room.getString("name");require(code.isNotBlank()&&code.length<=200&&name.isNotBlank()&&name.length<=200&&seen.add(code))}
            }
            else -> throw IllegalArgumentException("Unknown reminder preference")
        }
        val normalized=if(key=="favorites")JSONArray().apply{val a=value as JSONArray;for(i in 0 until a.length()){val r=a.getJSONObject(i);put(JSONObject().put("code",r.getString("code")).put("name",r.getString("name")))}}else value
        out.put(key,normalized);return out
    }
    fun effective(preferences:JSONObject,permission:Boolean)=JSONObject(preferences.toString()).apply {
        if(!permission)(switches+"favoritesOnly").forEach {put(it,false)}
    }
}

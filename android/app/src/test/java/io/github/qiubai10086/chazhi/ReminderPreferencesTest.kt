package io.github.qiubai10086.chazhi
import org.json.JSONObject
import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Test
class ReminderPreferencesTest {
 @Test fun allDefaultsMatch6797221803PlusExamNewInOneTable() {
  val expected=mapOf("classes" to true,"classLead" to 15,"firstOnly" to false,"classChanges" to true,"tomorrow" to false,"examNew" to true,"examChanges" to true,"examDayBefore" to true,"examLead" to true,"examLeadMinutes" to 60,"examStudy" to false,"roomSummary" to false,"roomTime" to "07:30","favoritesOnly" to false)
  val p=ReminderPreferences.defaults();assertEquals(expected,expected.keys.associateWith{p.get(it)});assertEquals(0,p.getJSONArray("favorites").length());assertTrue(ReminderPreferences.switches.all{!ReminderPreferences.effective(p,false).getBoolean(it)});assertEquals(expected,expected.keys.associateWith{ReminderPreferences.effective(p,true).get(it)})
 }
 @Test fun addingExamNewDefaultDoesNotResetManualExamLeadOffOrOtherSavedValues(){val saved=ReminderPreferences.defaults().put("examLead",false).put("classLead",20);saved.remove("examNew");val merged=ReminderPreferences.withDefaults(saved);assertTrue(merged.getBoolean("examNew"));assertFalse(merged.getBoolean("examLead"));assertEquals(20,merged.getInt("classLead"));assertEquals(60,merged.getInt("examLeadMinutes"))}
 @Test fun revokedPermissionTurnsAllRemindersOffWithoutErasingPreferences() {val p=ReminderPreferences.update(ReminderPreferences.defaults(),"tomorrow",true);val off=ReminderPreferences.effective(p,false);assertTrue(ReminderPreferences.switches.all{!off.getBoolean(it)});assertTrue(p.getBoolean("classes"));assertTrue(p.getBoolean("tomorrow"));assertTrue(ReminderPreferences.effective(p,true).getBoolean("tomorrow"))}
 @Test fun updatesPreserveOtherChoicesAndValidateValues() {val p=ReminderPreferences.defaults();assertEquals(20,ReminderPreferences.update(p,"classLead",20).getInt("classLead"));assertEquals(15,p.getInt("classLead"));for(pair in listOf("classLead" to 7,"examLeadMinutes" to 12,"roomTime" to "24:00","classes" to "true","unknown" to true)){try{ReminderPreferences.update(p,pair.first,pair.second);fail("invalid preference accepted")}catch(_:IllegalArgumentException){}}}
 @Test fun favoriteRoomsAreUniqueBoundedAndKeepTheirWholeName() {val room=JSONObject().put("code","sample").put("name","本部知行楼-A1203-智慧教室");val p=ReminderPreferences.update(ReminderPreferences.defaults(),"favorites",JSONArray().put(room));assertEquals(room.getString("name"),p.getJSONArray("favorites").getJSONObject(0).getString("name"));try{ReminderPreferences.update(p,"favorites",JSONArray().put(room).put(room));fail("duplicate accepted")}catch(_:IllegalArgumentException){};val many=JSONArray();for(i in 1..9)many.put(JSONObject().put("code","$i").put("name","A$i"));try{ReminderPreferences.update(p,"favorites",many);fail("9 favorites accepted")}catch(_:IllegalArgumentException){}}
}

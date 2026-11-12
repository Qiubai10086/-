package io.github.qiubai10086.chazhi
import org.json.JSONObject
import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Test
class ReminderPreferencesTest {
 @Test fun allDefaultsMatch6797221803PlusExamNewInOneTable() {
  val expected=mapOf("schema" to 2,"classes" to true,"classLead" to 15,"firstOnly" to false,"classChanges" to true,"tomorrow" to false,"tomorrowTime" to "21:00","examNew" to true,"examChanges" to true,"examBefore" to true,"examDayBefore" to true,"examDayBeforeTime" to "20:00","examLead" to true,"examLeadMinutes" to 60,"examStudy" to false,"examStudyDays" to 7,"examStudyTime" to "20:00","roomSummary" to false,"roomTime" to "07:30","favoritesOnly" to false)
  val p=ReminderPreferences.defaults();assertEquals(expected,expected.keys.associateWith{p.get(it)});assertEquals(0,p.getJSONArray("favorites").length());assertTrue(ReminderPreferences.switches.all{!ReminderPreferences.effective(p,false).getBoolean(it)});assertEquals(expected,expected.keys.associateWith{ReminderPreferences.effective(p,true).get(it)})
 }
 @Test fun addingExamNewDefaultDoesNotResetManualExamLeadOffOrOtherSavedValues(){val saved=ReminderPreferences.defaults().put("examLead",false).put("classLead",20);saved.remove("examNew");val merged=ReminderPreferences.withDefaults(saved);assertTrue(merged.getBoolean("examNew"));assertFalse(merged.getBoolean("examLead"));assertEquals(20,merged.getInt("classLead"));assertEquals(60,merged.getInt("examLeadMinutes"))}
 @Test fun revokedPermissionTurnsAllRemindersOffWithoutErasingPreferences() {val p=ReminderPreferences.update(ReminderPreferences.defaults(),"tomorrow",true);val off=ReminderPreferences.effective(p,false);assertTrue(ReminderPreferences.switches.all{!off.getBoolean(it)});assertTrue(p.getBoolean("classes"));assertTrue(p.getBoolean("tomorrow"));assertTrue(ReminderPreferences.effective(p,true).getBoolean("tomorrow"))}
 @Test fun updatesPreserveOtherChoicesAndValidateValues() {val p=ReminderPreferences.defaults();assertEquals(20,ReminderPreferences.update(p,"classLead",20).getInt("classLead"));assertEquals(15,p.getInt("classLead"));for(pair in listOf("classLead" to 7,"examLeadMinutes" to 12,"roomTime" to "24:00","classes" to "true","unknown" to true)){try{ReminderPreferences.update(p,pair.first,pair.second);fail("invalid preference accepted")}catch(_:IllegalArgumentException){}}}
 @Test fun schemaOneMigrationPreservesAllOldValuesAndDerivesMasterFromBothChildren() {
  for(day in listOf(false,true))for(lead in listOf(false,true)){
   val saved=ReminderPreferences.defaults().put("schema",1).put("examDayBefore",day).put("examLead",lead).put("examLeadMinutes",90).put("classLead",20).put("classes",false).put("roomTime","02:30")
   for(key in listOf("examBefore","examDayBeforeTime","examStudyDays","examStudyTime","tomorrowTime"))saved.remove(key)
   val next=ReminderPreferences.withDefaults(saved)
   assertEquals(2,next.getInt("schema"));assertEquals(day||lead,next.getBoolean("examBefore"))
   for(key in saved.keys())if(key!="schema")assertEquals(key,saved.get(key),next.get(key))
   assertEquals("20:00",next.getString("examDayBeforeTime"));assertEquals(7,next.getInt("examStudyDays"));assertEquals("21:00",next.getString("tomorrowTime"))
   assertEquals(next.toString(),ReminderPreferences.withDefaults(next).toString())
  }
 }
 @Test fun masterOffPreservesChildrenAndTimeButDisablesTheirAlarms() {
  var p=ReminderPreferences.defaults().put("examDayBeforeTime","22:30").put("examLeadMinutes",180)
  p=ReminderPreferences.update(p,"examBefore",false)
  assertTrue(p.getBoolean("examDayBefore"));assertTrue(p.getBoolean("examLead"))
  assertFalse(ReminderPreferences.effective(p,true).getBoolean("examDayBefore"));assertFalse(ReminderPreferences.effective(p,true).getBoolean("examLead"))
  p=ReminderPreferences.withDefaults(p);assertFalse(p.getBoolean("examBefore"))
  p=ReminderPreferences.update(p,"examBefore",true);assertTrue(p.getBoolean("examLead"));assertEquals(180,p.getInt("examLeadMinutes"));assertEquals("22:30",p.getString("examDayBeforeTime"))
 }
 @Test fun cancellingBothChildrenTurnsMasterOffAndReopeningCanChooseAgain() {
  var p=ReminderPreferences.update(ReminderPreferences.defaults(),"examDayBefore",false);assertTrue(p.getBoolean("examBefore"))
  p=ReminderPreferences.update(p,"examLead",false);assertFalse(p.getBoolean("examBefore"));assertFalse(p.getBoolean("examDayBefore"));assertFalse(p.getBoolean("examLead"))
  p=ReminderPreferences.update(p,"examBefore",true);assertTrue(p.getBoolean("examBefore"));assertTrue(p.getBoolean("examDayBefore"));assertTrue(p.getBoolean("examLead"))
 }
 @Test fun editableClocksAndDayMinuteChoicesAreValidatedWithoutChangingOtherPreferences() {
  val p=ReminderPreferences.defaults()
  for(key in listOf("examDayBeforeTime","examStudyTime","tomorrowTime","roomTime")){
   for(time in listOf("06:00","12:30","23:30"))assertEquals(time,ReminderPreferences.update(p,key,time).getString(key))
   for(time in listOf("05:59","23:31","24:00","6:00","20:60",""))try{ReminderPreferences.update(p,key,time);fail("$key accepted $time")}catch(_:IllegalArgumentException){}
  }
  for(n in listOf(30,60,90,120,180))assertEquals(n,ReminderPreferences.update(p,"examLeadMinutes",n).getInt("examLeadMinutes"))
  for(n in listOf(1,3,5,7,14))assertEquals(n,ReminderPreferences.update(p,"examStudyDays",n).getInt("examStudyDays"))
  for(pair in listOf("examLeadMinutes" to 180.5,"examStudyDays" to 2,"examStudyDays" to 7.5))try{ReminderPreferences.update(p,pair.first,pair.second);fail("invalid choice accepted")}catch(_:IllegalArgumentException){}
  assertEquals(60,p.getInt("examLeadMinutes"));assertEquals(7,p.getInt("examStudyDays"))
 }
 @Test fun favoriteRoomsAreUniqueBoundedAndKeepTheirWholeName() {val room=JSONObject().put("code","sample").put("name","本部知行楼-A1203-智慧教室");val p=ReminderPreferences.update(ReminderPreferences.defaults(),"favorites",JSONArray().put(room));assertEquals(room.getString("name"),p.getJSONArray("favorites").getJSONObject(0).getString("name"));try{ReminderPreferences.update(p,"favorites",JSONArray().put(room).put(room));fail("duplicate accepted")}catch(_:IllegalArgumentException){};val many=JSONArray();for(i in 1..9)many.put(JSONObject().put("code","$i").put("name","A$i"));try{ReminderPreferences.update(p,"favorites",many);fail("9 favorites accepted")}catch(_:IllegalArgumentException){}}
}

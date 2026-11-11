package io.github.qiubai10086.chazhi
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
class RequestTimingTest {
 @Test fun exportedReportDropsAllPrivateAndUnrecognizedContent() {
  val source=JSONObject("""{"account":"synthetic-secret","Cookie":"synthetic-secret","requests":[{"name":"GET 主课表","totalMs":5,"body":"synthetic-secret"},{"name":"synthetic-secret","totalMs":8}],"stages":[{"name":"课表","totalMs":12,"password":"synthetic-secret"}],"rounds":[{"round":1,"loginMs":4,"account":"synthetic-secret"}]}""")
  val out=sanitizedTimings(source);assertFalse(out.toString().contains("synthetic-secret"));assertEquals("GET 主课表",out.getJSONArray("requests").getJSONObject(0).getString("name"));assertEquals("学校其他请求",out.getJSONArray("requests").getJSONObject(1).getString("name"))
 }
 @Test fun missingDurationsAreNotTurnedIntoZeros() {
  val out=sanitizedTimings(JSONObject("""{"failed":true,"requests":[{"name":"GET 主课表","totalMs":3,"waitHeadersMs":null,"queueMs":-1,"downloadMs":"not-a-number","failed":true}]}"""))
  val row=out.getJSONArray("requests").getJSONObject(0);assertTrue(out.getBoolean("failed"));assertTrue(row.getBoolean("failed"));assertFalse(row.has("waitHeadersMs"));assertFalse(row.has("downloadMs"));assertFalse(row.has("queueMs"));assertEquals(3,row.getInt("totalMs"))
 }
 @Test fun absentNetworkEventsAreUnmeasured() {val values=RequestTiming().values();assertNull(values["connectionMs"]);assertNull(values["waitHeadersMs"]);assertNull(values["queueMs"]);assertTrue(values["nativeMs"]!!>=0)}
}

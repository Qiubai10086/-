package io.github.qiubai10086.chazhi

import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import java.io.File

@RunWith(Parameterized::class)
class BackgroundReferenceTest(private val name: String, private val case: JSONObject) {
    companion object {
        @JvmStatic @Parameterized.Parameters(name="{0}") fun fixtures(): List<Array<Any>> {
            val rows=JSONArray(File(requireNotNull(System.getProperty("chazhi.reference"))).readText(Charsets.UTF_8))
            return (0 until rows.length()).map { arrayOf(rows.getJSONObject(it).getString("name"),rows.getJSONObject(it)) }
        }
    }
    private class FakeWire(val responses: JSONArray) : SchoolWire {
        val calls=JSONArray();var index=0
        override fun request(method: String, url: String, fields: Map<String,String>?, headers: Map<String,String>): SchoolReply {
            var current=url;var verb=method;var data=fields
            repeat(11) {
                val u=current.toHttpUrl(); val clean=u.newBuilder().query(null).apply {
                    u.queryParameterNames.filter { it!="time" }.sorted().forEach { k -> u.queryParameterValues(k).forEach { addQueryParameter(k,it) } }
                }.build().toString().removeSuffix("?")
                val payload=data?.let { JSONObject(it.filterKeys { k -> k!="nd" }.mapValues { (k,v) -> if(k=="mm")"<rsa-ciphertext>" else v }) }
                calls.put(JSONObject().put("method",verb).put("url",clean).put("data",payload?:JSONObject.NULL))
                check(index<responses.length()) { "Missing fictional response" }; val raw=responses.getJSONObject(index++)
                if(raw.has("expectedPath"))assertEquals(raw.getString("expectedPath"),u.encodedPath)
                val status=raw.optInt("status",200)
                if(status !in listOf(301,302,303,307,308))return SchoolReply(status,raw.optString("url",current),if(raw.has("text"))raw.getString("text") else raw.opt("data")?.toString()?:"",raw.optString("mime","text/html"))
                current=u.resolve(raw.getString("location"))!!.toString()
                if(status==303||verb=="POST"&&status in listOf(301,302)){verb="GET";data=null}
            }
            error("Fictional redirect loop")
        }
    }
    private fun normalized(value: Any?): Any? = when(value) {
        null, JSONObject.NULL -> null
        is JSONObject -> value.keys().asSequence().associateWith { normalized(value.get(it)) }
        is JSONArray -> (0 until value.length()).map { normalized(value.get(it)) }
        is Number -> value.toDouble()
        else -> value
    }
    @Test fun matchesPythonValueErrorCallsAndProgress() {
        val wire=FakeWire(case.optJSONArray("responses")?:JSONArray());val progress=JSONArray()
        val client=BackgroundSchoolClient(wire,pause={})
        val op=case.getString("operation")
        val result=try {
            val value=when(op) {
                "auth" -> client.authenticate("synthetic-account","synthetic-vpn","synthetic-jw") { progress.put(it) }
                "configuration" -> client.configuration(wire.request("GET",ROOM_INDEX,null,emptyMap()))
                "rooms" -> client.rooms(case.optJSONObject("conditions")?.let { d -> d.keys().asSequence().associateWith { d.getString(it) } }?:emptyMap(),case.optInt("pageSize",15))
                "exams" -> client.exams(case.getJSONObject("config"))
                "timetable" -> BackgroundTimetable(wire,System::currentTimeMillis,{},{false}).fetch(case.getJSONObject("config"))
                else -> error(op)
            }
            if(value.has("checkedAt")){assertNotNull(java.time.Instant.parse(value.getString("checkedAt")));value.remove("checkedAt")}
            JSONObject().put("value",value)
        } catch(e: BackgroundSchoolFailure) {
            JSONObject().put("error",e.message).put("code",e.code).apply { if(op in listOf("auth","configuration"))put("diagnostic",e.diagnostic?:JSONObject.NULL) }
        }
        result.put("calls",wire.calls).put("progress",progress)
        assertEquals(name,normalized(case.getJSONObject("expected")),normalized(result))
    }
}

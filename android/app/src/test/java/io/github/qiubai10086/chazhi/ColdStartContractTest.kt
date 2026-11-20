package io.github.qiubai10086.chazhi

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.util.concurrent.TimeUnit

/** Executes the real frontend cold-start caller, not a new Kotlin imitation of its policy. */
class ColdStartContractTest {
    private fun run(mode:String):JSONObject {
        val root=File(requireNotNull(System.getProperty("chazhi.root")))
        val process=ProcessBuilder("node",File(root,"tests/native/cold-start-jvm.mjs").absolutePath,mode).directory(root).redirectErrorStream(true).start()
        assertTrue("Fictional cold start did not finish",process.waitFor(15,TimeUnit.SECONDS))
        val output=process.inputStream.bufferedReader(Charsets.UTF_8).readText()
        assertEquals("Actual JS entry failed with fake SchoolHttp",0,process.exitValue())
        return JSONObject(output)
    }
    @Test fun validSessionSendsOneVerificationAndZeroVpnOrJwLoginRequests() {
        val result=run("valid");val calls=result.getJSONArray("calls")
        assertTrue(result.getBoolean("sessionReused"));assertEquals(1,calls.length())
        assertEquals("GET",calls.getJSONObject(0).getString("method"))
        assertEquals("/cdjy/cdjy_cxKxcdlb.html",calls.getJSONObject(0).getString("path"))
        assertEquals(0,(0 until calls.length()).count {calls.getJSONObject(it).getString("path").let {p->p=="/users/sign_in"||p.startsWith("/xtgl/login_")}})
        assertEquals(0,result.getInt("discarded"));assertEquals(0,result.getInt("unconsumedResponses"))
    }
    @Test fun onlyExpiredVerificationFallsBackToExactlyOneFullLogin() {
        val result=run("expired");val calls=result.getJSONArray("calls");val paths=(0 until calls.length()).map {calls.getJSONObject(it).getString("path")}
        assertFalse(result.getBoolean("sessionReused"));assertEquals(7,calls.length());assertEquals(1,result.getInt("discarded"))
        assertEquals(2,paths.count{it=="/users/sign_in"});assertEquals(2,paths.count{it=="/xtgl/login_slogin.html"})
        assertEquals(1,paths.count{it=="/xtgl/login_getPublicKey.html"});assertEquals(2,paths.count{it=="/cdjy/cdjy_cxKxcdlb.html"});assertEquals(0,result.getInt("unconsumedResponses"))
    }
}

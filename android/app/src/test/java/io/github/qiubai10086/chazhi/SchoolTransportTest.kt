package io.github.qiubai10086.chazhi

import okhttp3.Cookie
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.*
import org.junit.Test

class SchoolTransportTest {
    @Test fun redirectsAndRetriesAreNeverAutomatic() {
        val t = SchoolTransport(); val c = t.client("synthetic-a")
        assertFalse(c.followRedirects); assertFalse(c.followSslRedirects); assertFalse(c.retryOnConnectionFailure)
        assertNull(c.cache); assertTrue(c.cookieJar is MemorySchoolCookies)
        t.clearAll()
    }
    @Test fun whitelistRejectsForeignHostsDowngradesPortsAndUserInfo() {
        val t = SchoolTransport()
        for (u in listOf("https://vpn.czjtu.edu.cn/x", "https://jw.vpn.czjtu.edu.cn/x")) assertTrue(t.allowed(u.toHttpUrl()))
        for (u in listOf("http://vpn.czjtu.edu.cn", "https://vpn.czjtu.edu.cn:8443", "https://vpn.czjtu.edu.cn.evil.invalid", "https://example.invalid", "https://user:pw@vpn.czjtu.edu.cn")) assertFalse(t.allowed(u.toHttpUrl()))
    }
    @Test fun accountJarsAreIndependentAndRespectHostPathSecureAndExpiry() {
        val t = SchoolTransport(); val vpn = "https://vpn.czjtu.edu.cn/users/start".toHttpUrl()
        val a = t.client("synthetic-a").cookieJar; val b = t.client("synthetic-b").cookieJar
        a.saveFromResponse(vpn, listOf(Cookie.parse(vpn, "sid=synthetic-only; Path=/users; Secure; HttpOnly")!!))
        assertEquals(1, a.loadForRequest(vpn).size); assertTrue(b.loadForRequest(vpn).isEmpty())
        assertTrue(a.loadForRequest("https://jw.vpn.czjtu.edu.cn/users/x".toHttpUrl()).isEmpty())
        assertTrue(a.loadForRequest("https://vpn.czjtu.edu.cn/other".toHttpUrl()).isEmpty())
        assertTrue(a.loadForRequest("http://vpn.czjtu.edu.cn/users/x".toHttpUrl()).isEmpty())
        a.saveFromResponse(vpn,listOf(Cookie.parse(vpn,"sid=gone; Path=/users; Secure; Max-Age=0")!!))
        assertTrue(a.loadForRequest(vpn).isEmpty())
        t.clearAll()
    }
    @Test fun logoutClearsCookiesCancelsOnlyItsAccountAndCannotReopenOldId() {
        val t = SchoolTransport(); val a = t.client("synthetic-a"); val b = t.client("synthetic-b")
        val url = "https://vpn.czjtu.edu.cn/".toHttpUrl()
        a.cookieJar.saveFromResponse(url,listOf(Cookie.parse(url,"sid=synthetic-a; Secure")!!))
        t.clear("synthetic-a"); assertTrue(a.cookieJar.loadForRequest(url).isEmpty())
        assertSame(b,t.client("synthetic-b"))
        try { t.client("synthetic-a"); fail("closed id reopened") } catch (_: IllegalArgumentException) { }
        t.clearAll()
    }
}

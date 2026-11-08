package io.github.qiubai10086.chazhi

import org.junit.Assert.*
import org.junit.Test

class VaultStoreTest {
    private class FakeCrypto : VaultCrypto {
        override fun seal(account: String, plaintext: ByteArray) = VaultSealed(account.toByteArray(), plaintext.map { (it.toInt() xor 77).toByte() }.toByteArray())
        override fun open(account: String, value: VaultSealed): ByteArray {
            if (!value.iv.contentEquals(account.toByteArray())) throw SecurityException("AAD mismatch")
            return value.ciphertext.map { (it.toInt() xor 77).toByte() }.toByteArray()
        }
    }
    private class FakeBlobs : VaultBlobs {
        val rows = mutableMapOf<String, VaultSealed>()
        override fun accounts() = rows.keys.toList()
        override fun read(account: String) = rows[account]
        override fun write(account: String, value: VaultSealed) { rows[account] = value }
        override fun forget(account: String) { rows.remove(account) }
    }
    @Test fun recordSurvivesStoreReconstructionWithFakeEncryption() {
        val blobs = FakeBlobs(); val cipher = FakeCrypto(); val store = VaultStore(cipher, blobs) { 1000L }
        store.save("synthetic-a", "test-vpn", "test-jw", manualLogin = true, preferred = true)
        val record = VaultStore(cipher, blobs) { 2000L }.load("synthetic-a")
        assertEquals("test-jw", record.jwPassword); assertEquals(1000L, record.lastManualLogin); assertTrue(record.preferred)
    }
    @Test fun changingAccountAadRejectsCiphertextSwappedBetweenAccounts() {
        val blobs = FakeBlobs(); val store = VaultStore(FakeCrypto(), blobs) { 1000L }
        store.save("synthetic-a", "v", "j", manualLogin = true)
        blobs.rows["synthetic-b"] = blobs.rows.getValue("synthetic-a")
        try { store.load("synthetic-b"); fail("wrong AAD accepted") } catch (_: SecurityException) { }
    }
    @Test fun sevenDaysBoundaryAndClockRollbackRequirePassword() {
        var tick = 1000L; val store = VaultStore(FakeCrypto(), FakeBlobs()) { tick }
        store.save("synthetic-a", "v", "j", manualLogin = true)
        tick = 1000L + VaultRecord.SEVEN_DAYS - 1; assertEquals("j", store.load("synthetic-a").jwPassword)
        for (t in listOf(1000L + VaultRecord.SEVEN_DAYS, 999L)) {
            tick = t; try { store.load("synthetic-a"); fail("outside window accepted") } catch (e: VaultFailure) { assertEquals("REENTER_PASSWORD", e.reason) }
        }
    }
    @Test fun silentAndProfileUpdatesDoNotExtendManualLoginDate() {
        var tick = 1000L; val store = VaultStore(FakeCrypto(), FakeBlobs()) { tick }
        store.save("synthetic-a", "v", "j", manualLogin = true)
        tick += 50000; store.save("synthetic-a", name = "虚构姓名", preferred = true)
        assertEquals(1000L, store.load("synthetic-a").lastManualLogin); assertEquals(1000L, store.load("synthetic-a").savedAt)
        store.save("synthetic-a", "new-v", "new-j", manualLogin = true); assertEquals(tick, store.load("synthetic-a").lastManualLogin)
    }
    @Test fun invalidPasswordBlocksUntilSuccessfulManualSave() {
        val store = VaultStore(FakeCrypto(), FakeBlobs()) { 1000L }
        store.save("synthetic-a", "v", "j", manualLogin = true)
        store.save("synthetic-a", invalidReason = "PASSWORD_INVALID", autoLoginEnabled = false)
        assertTrue(store.list().single().invalid)
        try { store.load("synthetic-a", automatic = false); fail("invalid accepted") } catch (_: VaultFailure) { }
        store.save("synthetic-a", "correct-v", "correct-j", manualLogin = true)
        assertFalse(store.load("synthetic-a").invalid)
    }
    @Test fun logoutDisablesAutoWithoutDeletingAndForgetAndClearDelete() {
        val store = VaultStore(FakeCrypto(), FakeBlobs()) { 1000L }
        for (a in listOf("a", "b")) store.save(a, "v", "j", manualLogin = true)
        store.save("a", autoLoginEnabled = false, preferred = false)
        try { store.load("a"); fail("auto login after logout") } catch (_: VaultFailure) { }
        assertEquals("j", store.load("a", automatic = false).jwPassword)
        store.forget("a"); assertEquals(listOf("b"), store.list().map { it.account })
        store.clear(); assertTrue(store.list().isEmpty())
    }
}

package io.github.qiubai10086.chazhi

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class ReminderGuideTest {
    @Test fun manufacturerNamesMapToTheExpectedGroups() {
        val cases = mapOf(
            ReminderBrand.VIVO to listOf("vivo", " IQOO "),
            ReminderBrand.OPPO to listOf("OPPO", "realme", "OnePlus"),
            ReminderBrand.XIAOMI to listOf("Xiaomi", "Redmi", "POCO"),
            ReminderBrand.HUAWEI to listOf("HUAWEI", "HONOR"),
            ReminderBrand.SAMSUNG to listOf("samsung"),
            ReminderBrand.OTHER to listOf("Google", "")
        )
        for ((group, names) in cases) for (name in names) assertEquals(name, group, ReminderBrand.from(name))
    }

    @Test fun triesBrandTargetsInOrderThenStopsAtFirstSuccess() {
        val opened = mutableListOf<SettingsTarget>()
        var fallback = false
        val result = openAutoStartSettings(ReminderBrand.VIVO, {
            opened.add(it)
            opened.size == 2
        }, {
            fallback = true
            true
        })
        assertEquals(ReminderBrand.VIVO.autoStart.take(2), opened)
        assertEquals(SettingsDestination.BRAND, result)
        assertFalse(fallback)
    }

    @Test fun failedBrandTargetsFallBackToAppDetails() {
        val opened = mutableListOf<SettingsTarget>()
        assertEquals(SettingsDestination.APP_DETAILS, openAutoStartSettings(ReminderBrand.OPPO, {
            opened.add(it)
            false
        }, { true }))
        assertEquals(ReminderBrand.OPPO.autoStart, opened)
        assertEquals(SettingsDestination.UNAVAILABLE, openAutoStartSettings(ReminderBrand.HUAWEI, { false }, { false }))
    }
}

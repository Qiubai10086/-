package io.github.qiubai10086.chazhi

import java.util.Locale

internal enum class ReminderBrand(val id: String, val autoStart: List<SettingsTarget> = emptyList()) {
    VIVO("vivo", listOf(
        SettingsTarget("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"),
        SettingsTarget("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"),
        SettingsTarget("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.PurviewTabActivity")
    )),
    OPPO("oppo", listOf(
        SettingsTarget("com.oplus.safecenter", "com.oplus.safecenter.startupapp.StartupAppListActivity"),
        SettingsTarget("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"),
        SettingsTarget("com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity")
    )),
    XIAOMI("xiaomi", listOf(
        SettingsTarget("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")
    )),
    HUAWEI("huawei", listOf(
        SettingsTarget("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
        SettingsTarget("com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"),
        SettingsTarget("com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity")
    )),
    SAMSUNG("samsung"),
    OTHER("other");

    companion object {
        fun from(manufacturer: String) = when (manufacturer.trim().lowercase(Locale.ROOT)) {
            "vivo", "iqoo" -> VIVO
            "oppo", "realme", "oneplus" -> OPPO
            "xiaomi", "redmi", "poco" -> XIAOMI
            "huawei", "honor" -> HUAWEI
            "samsung" -> SAMSUNG
            else -> OTHER
        }
    }
}

internal data class SettingsTarget(val packageName: String, val activityName: String)
internal enum class SettingsDestination { BRAND, APP_DETAILS, UNAVAILABLE }

internal fun openAutoStartSettings(
    brand: ReminderBrand, open: (SettingsTarget) -> Boolean, openAppDetails: () -> Boolean
): SettingsDestination = when {
    brand.autoStart.any(open) -> SettingsDestination.BRAND
    openAppDetails() -> SettingsDestination.APP_DETAILS
    else -> SettingsDestination.UNAVAILABLE
}

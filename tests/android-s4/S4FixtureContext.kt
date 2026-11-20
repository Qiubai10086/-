package io.github.qiubai10086.chazhi

import android.content.Context
import android.content.ContextWrapper
import java.io.File

/** Passed explicitly to reminders; never redirects a real plugin/background worker. */
internal class S4FixtureContext(base:Context):ContextWrapper(base) {
    val storage=S4FixtureStorage(base.noBackupFilesDir)
    override fun getNoBackupFilesDir():File=storage.noBackup
    override fun getFilesDir():File=storage.files
    override fun getCacheDir():File=storage.cache
    override fun getApplicationContext():Context=this
}

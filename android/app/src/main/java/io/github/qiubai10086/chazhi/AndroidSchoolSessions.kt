package io.github.qiubai10086.chazhi

import android.content.Context
import java.io.File

internal object AndroidSchoolSessions {
    private var value:SchoolSessionPool?=null
    fun pool(context:Context):SchoolSessionPool=synchronized(AndroidAccounts.lock) {
        value?:SchoolSessionPool(
            SchoolCookieStore(AndroidVaultCrypto(),PrivateVaultBlobs(File(context.noBackupFilesDir,"secure-vault/sessions"))),
            { account -> synchronized(AndroidAccounts.lock) {try {AndroidAccounts.vault(context).load(account);true}catch(_:Exception){false}} }
        ).also {value=it}
    }
}

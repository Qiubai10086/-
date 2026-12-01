package io.github.qiubai10086.chazhi

import android.content.Context
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest

/** Preferences and query snapshots only, readable by receivers without accessing WebView storage. */
internal class ReminderFiles(context:Context) {
    private val root=File(context.noBackupFilesDir,"reminders").apply {check(isDirectory||mkdirs())}
    fun key(account:String)=MessageDigest.getInstance("SHA-256").digest(account.toByteArray()).joinToString(""){"%02x".format(it)}
    private fun file(account:String,kind:String):AtomicFile {
        require(kind in setOf("prefs","timetable","exams","rooms","grades","pending","schedule","summary"))
        return AtomicFile(File(root,key(account)+".$kind.json"))
    }
    private fun read(file:AtomicFile):JSONObject? {
        if(!file.baseFile.exists()&&!File(file.baseFile.path+".bak").exists())return null
        return file.openRead().bufferedReader(Charsets.UTF_8).use {JSONObject(it.readText())}
    }
    private fun write(file:AtomicFile,data:JSONObject) {
        val out=file.startWrite();try {out.write(data.toString().toByteArray(Charsets.UTF_8));file.finishWrite(out)}catch(e:Exception){file.failWrite(out);throw e}
    }
    fun read(account:String,kind:String)=read(file(account,kind))
    fun write(account:String,kind:String,data:JSONObject)=write(file(account,kind),data)
    fun preferences(account:String):JSONObject {
        read(account,"prefs")?.let {saved->val merged=ReminderPreferences.withDefaults(saved);if(merged.toString()!=saved.toString())write(account,"prefs",merged);return merged}
        return ReminderPreferences.defaults().also {write(account,"prefs",it)}
    }
    fun meta()=read(AtomicFile(File(root,"device.json")))?:JSONObject()
    fun meta(data:JSONObject)=write(AtomicFile(File(root,"device.json")),data)
    fun forget(account:String) {for(kind in listOf("prefs","timetable","exams","rooms","grades","pending","schedule","summary"))file(account,kind).delete()}
}

internal object ReminderState {
    val lock=Any()
    fun active(context:Context)=synchronized(lock){ReminderFiles(context).meta().optString("account","")}
}

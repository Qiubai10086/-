package io.github.qiubai10086.chazhi

import java.io.File
import java.nio.file.Files
import java.util.Comparator

/** Test-APK only. These exact paths also back S4FixtureContext; no real account paths. */
internal class S4FixtureStorage(parent:File) {
    private val parent=parent.canonicalFile
    val root=File(this.parent,"s4-reminder-fixture")
    val noBackup=File(root,"no-backup")
    val files=File(root,"files")
    val cache=File(root,"cache")
    fun enter(){check(root.canonicalFile.parentFile==parent);for(dir in listOf(noBackup,files,cache))check(dir.isDirectory||dir.mkdirs())}
    fun clear(){
        check(root.canonicalFile.parentFile==parent)
        if(root.exists())Files.walk(root.toPath()).use{paths->paths.sorted(Comparator.reverseOrder()).forEach{Files.delete(it)}}
    }
}

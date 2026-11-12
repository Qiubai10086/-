package io.github.qiubai10086.chazhi

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.Executors
import org.json.JSONObject

class RequestPriorityTest {
    @Test fun completePriorityTableMatchesActualJsAll18Entries() {
        val process=ProcessBuilder("node","tests/native/request-priority-jvm.mjs","table").directory(File(System.getProperty("chazhi.root"))).redirectErrorStream(true).start()
        val text=process.inputStream.bufferedReader().readText();assertEquals(text,0,process.waitFor());val table=JSONObject(text);val queue=SchoolRequestQueue()
        for(view in SchoolRequestQueue.views){queue.configure(view,true);for(kind in SchoolRequestQueue.kinds)assertEquals("$view/$kind",table.getJSONObject(view).getInt(kind),queue.priority(kind))}
    }
    private fun verify(view:String,expected:String) {
        // Native gate: occupy three slots plus a fourth releasable slot. Only one
        // queued task can start, avoiding assertions on simultaneous thread order.
        val queue=SchoolRequestQueue();queue.configure(view,true)
        val pool=Executors.newFixedThreadPool(8);val entered=CountDownLatch(4)
        val held=CountDownLatch(1);val fourth=CountDownLatch(1);val first=CountDownLatch(1)
        val started=java.util.Collections.synchronizedList(mutableListOf<String>())
        try {
            val holders=(1..4).map { n->pool.submit {queue.run {entered.countDown();(if(n==4)fourth else held).await(5,TimeUnit.SECONDS)}} }
            assertTrue(entered.await(5,TimeUnit.SECONDS))
            val tasks=listOf("room-bulk","exams","timetable","room-focus").map {kind->pool.submit {queue.run(kind){started.add(kind);first.countDown();held.await(5,TimeUnit.SECONDS)}}}
            val until=System.nanoTime()+TimeUnit.SECONDS.toNanos(5)
            while(queue.queued()<4&&System.nanoTime()<until)Thread.yield()
            assertEquals(4,queue.queued());fourth.countDown();assertTrue(first.await(5,TimeUnit.SECONDS));assertEquals(expected,started.first())
            held.countDown();(holders+tasks).forEach {it.get(5,TimeUnit.SECONDS)}
        }finally{held.countDown();fourth.countDown();pool.shutdownNow()}
        // Actual JS session also has a gate; prove its FIFO cannot undo Kotlin priority.
        val root=File(System.getProperty("chazhi.root"))
        val process=ProcessBuilder("node","tests/native/request-priority-jvm.mjs",view).directory(root).redirectErrorStream(true).start()
        val text=process.inputStream.bufferedReader().readText();assertEquals(text,0,process.waitFor())
        assertEquals(expected,JSONObject(text).getString("first"))
    }
    @Test fun classroomsCurrentThenNextBeforePrimaries()=verify("classrooms","room-focus")
    @Test fun timetableCurrentBeforeExamsAndRoomBatch()=verify("timetable","timetable")
    @Test fun examsCurrentBeforeTimetableAndRoomBatch()=verify("exams","exams")
    @Test fun waitingWorkFollowsViewSwitchWithoutCancellingActiveWork() {
        val queue=SchoolRequestQueue();queue.configure("timetable",true)
        val pool=Executors.newFixedThreadPool(7);val entered=CountDownLatch(4);val held=CountDownLatch(1);val fourth=CountDownLatch(1);val first=CountDownLatch(1)
        val started=java.util.Collections.synchronizedList(mutableListOf<String>())
        try {
            val holders=(1..4).map {n->pool.submit {queue.run {entered.countDown();(if(n==4)fourth else held).await(5,TimeUnit.SECONDS)}}};assertTrue(entered.await(5,TimeUnit.SECONDS))
            val tasks=listOf("room-bulk","timetable","exams").map {kind->pool.submit {queue.run(kind){started.add(kind);first.countDown();held.await(5,TimeUnit.SECONDS)}}}
            val until=System.nanoTime()+TimeUnit.SECONDS.toNanos(5);while(queue.queued()<3&&System.nanoTime()<until)Thread.yield();assertEquals(3,queue.queued())
            queue.configure("exams",true);assertEquals(0,started.size);fourth.countDown();assertTrue(first.await(5,TimeUnit.SECONDS));assertEquals("exams",started.first())
            held.countDown();(holders+tasks).forEach {it.get(5,TimeUnit.SECONDS)}
        }finally{held.countDown();fourth.countDown();pool.shutdownNow()}
    }
}

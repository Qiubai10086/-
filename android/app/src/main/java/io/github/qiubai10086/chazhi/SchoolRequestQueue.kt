package io.github.qiubai10086.chazhi

/** Shared foreground/background limit. Only waiting work is reprioritized. */
internal class SchoolRequestQueue {
    companion object {
        val kinds=setOf("auth","timetable","exams","room-focus","room-bulk","background")
        val views=setOf("classrooms","timetable","exams")
    }
    private data class Ticket(val kind:String,val sequence:Long)
    private val lock=Object()
    private val waiting=mutableListOf<Ticket>()
    private var sequence=0L
    private var active=0
    private var rooms=0
    private var view="classrooms"
    private var primaryPending=false
    private fun room(kind:String)=kind=="room-focus"||kind=="room-bulk"
    internal fun priority(kind:String):Int = when {
        kind=="auth" -> -1
        view=="classrooms"&&kind=="room-focus" -> 0
        view!="classrooms"&&kind==view -> 0
        kind=="timetable" -> 1
        kind=="exams" -> if(view=="classrooms")2 else 1
        kind=="room-focus" -> 2
        kind=="room-bulk" -> 3
        else -> 4
    }
    fun configure(currentView:String,pending:Boolean) = synchronized(lock) {
        require(currentView in views)
        view=currentView;primaryPending=pending;lock.notifyAll()
    }
    internal fun queued():Int=synchronized(lock){waiting.size}
    fun <T> run(kind:String="background",action:()->T):T {
        require(kind in kinds)
        synchronized(lock) {
            val ticket=Ticket(kind,++sequence);waiting.add(ticket)
            try {
                while(true) {
                    val next=waiting.filter { !room(it.kind)||!primaryPending||rooms<2 }
                        .minWithOrNull(compareBy<Ticket> {priority(it.kind)}.thenBy {it.sequence})
                    if(active<4&&next===ticket)break
                    lock.wait()
                }
                waiting.remove(ticket);active++;if(room(kind))rooms++
                lock.notifyAll()
            } catch(error:InterruptedException) {waiting.remove(ticket);lock.notifyAll();throw error}
        }
        try {return action()} finally {synchronized(lock){active--;if(room(kind))rooms--;lock.notifyAll()}}
    }
}

internal data class SchoolRequestKind(val value:String)

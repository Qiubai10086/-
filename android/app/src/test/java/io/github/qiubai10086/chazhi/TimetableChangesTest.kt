package io.github.qiubai10086.chazhi

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.Instant

class TimetableChangesTest {
    private val fixture=JSONObject(File("../../tests/fixtures/timetable-changes.json").readText())
    private val now=Instant.parse("2026-10-26T02:22:30Z").toEpochMilli()

    private fun snapshot(rows:JSONArray,term:String="2026|3")=JSONObject()
        .put("term",term).put("generation",1).put("config",fixture.getJSONObject("config"))
        .put("data",JSONObject().put("courses",rows))
    private fun before()=snapshot(fixture.getJSONArray("before"))
    private fun after()=snapshot(fixture.getJSONArray("after"))

    @Test fun sharedWebFixtureMatchesNotificationTypesAndSubjects() {
        val expected=fixture.getJSONArray("expected")
        val verbs=mapOf("new" to "新增","changed" to "变动","cancelled" to "取消")
        val labels=(0 until expected.length()).map { i->
            val item=expected.getJSONArray(i)
            verbs.getValue(item.getString(0))+" "+item.getString(1)
        }.sorted()
        val changes=ReminderPlan.courseChanges(before(),after(),now)
        assertEquals(labels,changes.map {it.substringBefore(" · ")}.sorted())
        assertTrue(changes.single {it.contains("工程制图")}.endsWith("示例楼 A405"))
        assertEquals(changes,ReminderChanges.collect("timetable",before(),after(),JSONObject().put("classChanges",true),now).map {it.body})
    }

    @Test fun firstSnapshotAndNewTermDoNotNotify() {
        assertTrue(ReminderPlan.courseChanges(null,after(),now).isEmpty())
        assertTrue(ReminderPlan.courseChanges(before(),after().put("term","2026|12"),now).isEmpty())
    }

    @Test fun completedOccurrencesDoNotNotify() {
        val later=Instant.parse("2026-10-30T10:00:00Z").toEpochMilli()
        assertTrue(ReminderPlan.courseChanges(before(),after(),later).isEmpty())
    }

    @Test fun uniqueCrossWeekMoveDoesNotGhostAtItsPreviousTime() {
        val old=JSONObject(fixture.getJSONArray("before").getJSONObject(0).toString())
        val next=JSONObject(old.toString()).put("weeks",JSONArray(listOf(9)))
        assertTrue(ReminderPlan.courseChanges(snapshot(JSONArray().put(old)),snapshot(JSONArray().put(next)),now).single().startsWith("变动 工程制图"))
        old.put("weeks",JSONArray(listOf(8,9)))
        next.put("weeks",JSONArray(listOf(10,11)))
        val ambiguous=ReminderPlan.courseChanges(snapshot(JSONArray().put(old)),snapshot(JSONArray().put(next)),now)
        assertEquals(2,ambiguous.size)
        assertEquals(setOf("取消","新增"),ambiguous.map {it.substringBefore(" ")}.toSet())
    }
}

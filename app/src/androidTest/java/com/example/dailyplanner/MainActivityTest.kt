package com.example.dailyplanner

import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.action.ViewActions.click
import androidx.test.espresso.action.ViewActions.typeText
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.ViewMatchers.isDisplayed
import androidx.test.espresso.matcher.ViewMatchers.withId
import androidx.test.espresso.matcher.ViewMatchers.withText
import androidx.test.ext.junit.rules.ActivityScenarioRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MainActivityTest {

    @get:Rule
    val activityRule = ActivityScenarioRule(MainActivity::class.java)

    @Test
    fun addTask_displaysInList() {
        val taskTitle = "Test Task"
        val taskDescription = "This is a test task."

        // Click on the "Add Task" button
        onView(withId(R.id.addTaskFab)).perform(click())

        // Enter task details
        onView(withId(R.id.addTaskTitle)).perform(typeText(taskTitle))
        onView(withId(R.id.addTaskDescription)).perform(typeText(taskDescription))

        // Save the task
        onView(withId(R.id.saveTaskButton)).perform(click())

        // Check if the task is displayed on the main screen
        onView(withText(taskTitle)).check(matches(isDisplayed()))
        onView(withText(taskDescription)).check(matches(isDisplayed()))
    }
}

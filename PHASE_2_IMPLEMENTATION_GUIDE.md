# Phase 2 Implementation Guide: Smart Suggestions & Analytics

## Overview
This guide covers implementing productivity analytics, smart scheduling, and voice enhancements.

## Step 1: Productivity Analytics Dashboard

### 1.1 Analytics Data Models

```kotlin
// File: app/src/main/java/com/example/dailyplanner/analytics/AnalyticsModels.kt

package com.example.dailyplanner.analytics

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "task_analytics")
data class TaskAnalytics(
    @PrimaryKey(autoGenerate = true)
    val id: Int = 0,
    val taskId: Int,
    val action: String, // CREATED, COMPLETED, MODIFIED, DELETED
    val timestamp: Long,
    val completionTime: Long? = null, // Time taken to complete (if applicable)
    val originalDueDate: Long? = null,
    val actualCompletionDate: Long? = null,
    val procrastinationTime: Long = 0, // Delay from due date
    val category: String = "",
    val priority: Int = 0
)

@Entity(tableName = "productivity_metrics")
data class ProductivityMetrics(
    @PrimaryKey
    val date: String, // YYYY-MM-DD format
    val tasksCreated: Int = 0,
    val tasksCompleted: Int = 0,
    val tasksOverdue: Int = 0,
    val averageCompletionTime: Long = 0,
    val totalFocusTime: Long = 0,
    val productivityScore: Float = 0.0f,
    val streak: Int = 0
)

data class ProductivityInsight(
    val type: InsightType,
    val title: String,
    val description: String,
    val actionSuggestion: String,
    val confidence: Float,
    val data: Map<String, Any> = emptyMap()
)

enum class InsightType {
    PRODUCTIVITY_TREND,
    OPTIMAL_TIME,
    TASK_PATTERN,
    COMPLETION_RATE,
    PROCRASTINATION_ALERT,
    ACHIEVEMENT
}
```

### 1.2 Analytics Service

```kotlin
// File: app/src/main/java/com/example/dailyplanner/analytics/AnalyticsService.kt

package com.example.dailyplanner.analytics

import android.content.Context
import androidx.lifecycle.LiveData
import androidx.lifecycle.MutableLiveData
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.*
import kotlin.math.abs

class AnalyticsService(
    private val analyticsDao: AnalyticsDao,
    private val taskDao: EnhancedTaskDao,
    private val context: Context
) {

    suspend fun recordTaskAction(taskId: Int, action: String, additionalData: Map<String, Any> = emptyMap()) {
        withContext(Dispatchers.IO) {
            val analytics = TaskAnalytics(
                taskId = taskId,
                action = action,
                timestamp = System.currentTimeMillis(),
                completionTime = additionalData["completionTime"] as? Long,
                originalDueDate = additionalData["originalDueDate"] as? Long,
                actualCompletionDate = additionalData["actualCompletionDate"] as? Long,
                procrastinationTime = additionalData["procrastinationTime"] as? Long ?: 0,
                category = additionalData["category"] as? String ?: "",
                priority = additionalData["priority"] as? Int ?: 0
            )
            analyticsDao.insertAnalytics(analytics)
        }
    }

    suspend fun calculateDailyMetrics(date: String): ProductivityMetrics {
        return withContext(Dispatchers.IO) {
            val startOfDay = getStartOfDay(date)
            val endOfDay = getEndOfDay(date)
            
            val analytics = analyticsDao.getAnalyticsForPeriod(startOfDay, endOfDay)
            
            val tasksCreated = analytics.count { it.action == "CREATED" }
            val tasksCompleted = analytics.count { it.action == "COMPLETED" }
            val completedAnalytics = analytics.filter { it.action == "COMPLETED" }
            
            val averageCompletionTime = if (completedAnalytics.isNotEmpty()) {
                completedAnalytics.mapNotNull { it.completionTime }.average().toLong()
            } else 0L
            
            val tasksOverdue = analytics.count { 
                it.action == "COMPLETED" && it.procrastinationTime > 0 
            }
            
            val productivityScore = calculateProductivityScore(
                tasksCreated, tasksCompleted, tasksOverdue, averageCompletionTime
            )
            
            val previousMetrics = analyticsDao.getMetrics(getPreviousDate(date))
            val streak = calculateStreak(productivityScore, previousMetrics?.streak ?: 0)
            
            ProductivityMetrics(
                date = date,
                tasksCreated = tasksCreated,
                tasksCompleted = tasksCompleted,
                tasksOverdue = tasksOverdue,
                averageCompletionTime = averageCompletionTime,
                productivityScore = productivityScore,
                streak = streak
            ).also {
                analyticsDao.insertMetrics(it)
            }
        }
    }

    suspend fun generateInsights(timeframe: Int = 7): List<ProductivityInsight> {
        return withContext(Dispatchers.IO) {
            val insights = mutableListOf<ProductivityInsight>()
            val endDate = System.currentTimeMillis()
            val startDate = endDate - (timeframe * 24 * 60 * 60 * 1000L)
            
            val analytics = analyticsDao.getAnalyticsForPeriod(startDate, endDate)
            
            // Productivity trend analysis
            insights.add(analyzeProductivityTrend(analytics))
            
            // Optimal time analysis
            insights.add(analyzeOptimalTimes(analytics))
            
            // Task pattern analysis
            insights.add(analyzeTaskPatterns(analytics))
            
            // Completion rate analysis
            insights.add(analyzeCompletionRate(analytics))
            
            // Procrastination analysis
            insights.add(analyzeProcrastination(analytics))
            
            insights
        }
    }

    private fun analyzeProductivityTrend(analytics: List<TaskAnalytics>): ProductivityInsight {
        val dailyGroups = analytics.groupBy { 
            SimpleDateFormat("yyyy-MM-dd", Locale.getDefault()).format(Date(it.timestamp))
        }
        
        val dailyScores = dailyGroups.map { (date, dayAnalytics) ->
            val completed = dayAnalytics.count { it.action == "COMPLETED" }
            val created = dayAnalytics.count { it.action == "CREATED" }
            if (created > 0) completed.toFloat() / created else 0f
        }
        
        val trend = if (dailyScores.size >= 2) {
            val recent = dailyScores.takeLast(3).average()
            val previous = dailyScores.dropLast(3).takeLast(3).average()
            when {
                recent > previous + 0.1 -> "improving"
                recent < previous - 0.1 -> "declining"
                else -> "stable"
            }
        } else "insufficient_data"
        
        return ProductivityInsight(
            type = InsightType.PRODUCTIVITY_TREND,
            title = when (trend) {
                "improving" -> "📈 Productivity Improving!"
                "declining" -> "📉 Productivity Declining"
                "stable" -> "📊 Steady Performance"
                else -> "📊 Building Momentum"
            },
            description = when (trend) {
                "improving" -> "Your task completion rate has improved over the past few days. Keep up the great work!"
                "declining" -> "Your productivity has decreased recently. Consider reviewing your task load and priorities."
                "stable" -> "You're maintaining consistent productivity levels."
                else -> "Complete more tasks to see detailed trends."
            },
            actionSuggestion = when (trend) {
                "improving" -> "Continue with your current approach and consider taking on slightly more challenging tasks."
                "declining" -> "Try breaking large tasks into smaller ones or adjusting your schedule."
                "stable" -> "Consider setting new productivity goals to challenge yourself."
                else -> "Focus on completing your current tasks to establish a baseline."
            },
            confidence = if (dailyScores.size >= 5) 0.9f else 0.6f,
            data = mapOf("trend" to trend, "dailyScores" to dailyScores)
        )
    }

    private fun analyzeOptimalTimes(analytics: List<TaskAnalytics>): ProductivityInsight {
        val completedTasks = analytics.filter { it.action == "COMPLETED" && it.completionTime != null }
        
        if (completedTasks.isEmpty()) {
            return ProductivityInsight(
                type = InsightType.OPTIMAL_TIME,
                title = "⏰ Finding Your Peak Hours",
                description = "Complete more tasks to discover your optimal working times.",
                actionSuggestion = "Track task completion times for personalized insights.",
                confidence = 0.3f
            )
        }
        
        val hourlyPerformance = completedTasks.groupBy { 
            Calendar.getInstance().apply { timeInMillis = it.timestamp }.get(Calendar.HOUR_OF_DAY)
        }.mapValues { (_, tasks) ->
            tasks.map { it.completionTime!! }.average()
        }
        
        val bestHour = hourlyPerformance.minByOrNull { it.value }?.key ?: 9
        val timeRange = when (bestHour) {
            in 6..11 -> "morning (${bestHour}:00 - ${bestHour + 2}:00)"
            in 12..17 -> "afternoon (${bestHour}:00 - ${bestHour + 2}:00)"
            else -> "evening (${bestHour}:00 - ${(bestHour + 2) % 24}:00)"
        }
        
        return ProductivityInsight(
            type = InsightType.OPTIMAL_TIME,
            title = "⏰ Peak Performance Time",
            description = "You complete tasks fastest during the $timeRange.",
            actionSuggestion = "Schedule your most important tasks during $timeRange for maximum efficiency.",
            confidence = if (completedTasks.size >= 10) 0.8f else 0.5f,
            data = mapOf("bestHour" to bestHour, "hourlyPerformance" to hourlyPerformance)
        )
    }

    private fun analyzeTaskPatterns(analytics: List<TaskAnalytics>): ProductivityInsight {
        val categoryPerformance = analytics.filter { it.action == "COMPLETED" }
            .groupBy { it.category }
            .mapValues { (_, tasks) -> 
                tasks.size to (tasks.mapNotNull { it.completionTime }.average().takeIf { !it.isNaN() } ?: 0.0)
            }
        
        val bestCategory = categoryPerformance.maxByOrNull { it.value.first }?.key ?: "Personal"
        val worstCategory = categoryPerformance.filter { it.value.first > 0 }
            .minByOrNull { it.value.first }?.key
        
        return ProductivityInsight(
            type = InsightType.TASK_PATTERN,
            title = "🎯 Task Category Insights",
            description = "You excel at $bestCategory tasks" + 
                if (worstCategory != null) " but struggle with $worstCategory tasks." else ".",
            actionSuggestion = if (worstCategory != null) {
                "Consider breaking down $worstCategory tasks into smaller steps or scheduling them during your peak hours."
            } else {
                "Continue focusing on your strengths while gradually expanding to new areas."
            },
            confidence = if (categoryPerformance.size >= 3) 0.7f else 0.4f,
            data = mapOf("categoryPerformance" to categoryPerformance)
        )
    }

    private fun analyzeCompletionRate(analytics: List<TaskAnalytics>): ProductivityInsight {
        val created = analytics.count { it.action == "CREATED" }
        val completed = analytics.count { it.action == "COMPLETED" }
        val rate = if (created > 0) completed.toFloat() / created else 0f
        
        return ProductivityInsight(
            type = InsightType.COMPLETION_RATE,
            title = when {
                rate >= 0.8 -> "🏆 Excellent Completion Rate"
                rate >= 0.6 -> "👍 Good Completion Rate"
                rate >= 0.4 -> "📈 Room for Improvement"
                else -> "🎯 Focus on Completion"
            },
            description = "You complete ${(rate * 100).toInt()}% of your tasks ($completed out of $created).",
            actionSuggestion = when {
                rate >= 0.8 -> "Outstanding! Consider taking on more challenging or additional tasks."
                rate >= 0.6 -> "Good progress! Try to identify what prevents you from completing remaining tasks."
                rate >= 0.4 -> "Focus on completing existing tasks before adding new ones."
                else -> "Start with 1-2 simple tasks daily to build momentum."
            },
            confidence = if (created >= 5) 0.9f else 0.5f,
            data = mapOf("completionRate" to rate, "created" to created, "completed" to completed)
        )
    }

    private fun analyzeProcrastination(analytics: List<TaskAnalytics>): ProductivityInsight {
        val completedTasks = analytics.filter { 
            it.action == "COMPLETED" && it.originalDueDate != null && it.actualCompletionDate != null 
        }
        
        if (completedTasks.isEmpty()) {
            return ProductivityInsight(
                type = InsightType.PROCRASTINATION_ALERT,
                title = "⏱️ Tracking Timeliness",
                description = "Set due dates to track task completion timeliness.",
                actionSuggestion = "Add due dates to your tasks for better time management insights.",
                confidence = 0.3f
            )
        }
        
        val onTimeCount = completedTasks.count { it.procrastinationTime <= 0 }
        val onTimeRate = onTimeCount.toFloat() / completedTasks.size
        val avgDelay = completedTasks.filter { it.procrastinationTime > 0 }
            .map { it.procrastinationTime }
            .average()
            .takeIf { !it.isNaN() } ?: 0.0
        
        return ProductivityInsight(
            type = InsightType.PROCRASTINATION_ALERT,
            title = when {
                onTimeRate >= 0.8 -> "⏰ Excellent Time Management"
                onTimeRate >= 0.6 -> "⏰ Good Time Awareness"
                else -> "⏰ Time Management Focus Needed"
            },
            description = "You complete ${(onTimeRate * 100).toInt()}% of tasks on time." +
                if (avgDelay > 0) " Average delay: ${formatDuration(avgDelay.toLong())}" else "",
            actionSuggestion = when {
                onTimeRate >= 0.8 -> "Great time management! Consider setting more ambitious deadlines."
                onTimeRate >= 0.6 -> "Try setting reminders earlier or breaking large tasks into smaller deadlines."
                else -> "Focus on completing tasks by their due dates. Consider setting intermediate milestones."
            },
            confidence = if (completedTasks.size >= 5) 0.8f else 0.5f,
            data = mapOf("onTimeRate" to onTimeRate, "avgDelay" to avgDelay)
        )
    }

    private fun calculateProductivityScore(
        created: Int, completed: Int, overdue: Int, avgCompletionTime: Long
    ): Float {
        if (created == 0) return 0f
        
        val completionRate = completed.toFloat() / created
        val overdueRate = if (completed > 0) overdue.toFloat() / completed else 0f
        val timeEfficiency = if (avgCompletionTime > 0) {
            (1f - (avgCompletionTime / (2 * 60 * 60 * 1000f))).coerceIn(0f, 1f)
        } else 0.5f
        
        return ((completionRate * 0.5f) + ((1f - overdueRate) * 0.3f) + (timeEfficiency * 0.2f)) * 100f
    }

    private fun calculateStreak(todayScore: Float, previousStreak: Int): Int {
        return if (todayScore >= 60f) previousStreak + 1 else 0
    }

    private fun formatDuration(millis: Long): String {
        val hours = millis / (60 * 60 * 1000)
        val minutes = (millis % (60 * 60 * 1000)) / (60 * 1000)
        return when {
            hours > 0 -> "${hours}h ${minutes}m"
            minutes > 0 -> "${minutes}m"
            else -> "< 1m"
        }
    }

    private fun getStartOfDay(date: String): Long {
        val calendar = Calendar.getInstance()
        val dateFormat = SimpleDateFormat("yyyy-MM-dd", Locale.getDefault())
        calendar.time = dateFormat.parse(date) ?: Date()
        calendar.set(Calendar.HOUR_OF_DAY, 0)
        calendar.set(Calendar.MINUTE, 0)
        calendar.set(Calendar.SECOND, 0)
        calendar.set(Calendar.MILLISECOND, 0)
        return calendar.timeInMillis
    }

    private fun getEndOfDay(date: String): Long {
        return getStartOfDay(date) + (24 * 60 * 60 * 1000L) - 1
    }

    private fun getPreviousDate(date: String): String {
        val calendar = Calendar.getInstance()
        val dateFormat = SimpleDateFormat("yyyy-MM-dd", Locale.getDefault())
        calendar.time = dateFormat.parse(date) ?: Date()
        calendar.add(Calendar.DAY_OF_MONTH, -1)
        return dateFormat.format(calendar.time)
    }
}
```

### 1.3 Analytics DAO

```kotlin
// File: app/src/main/java/com/example/dailyplanner/analytics/AnalyticsDao.kt

package com.example.dailyplanner.analytics

import androidx.room.*
import kotlinx.coroutines.flow.Flow

@Dao
interface AnalyticsDao {

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAnalytics(analytics: TaskAnalytics)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertMetrics(metrics: ProductivityMetrics)

    @Query("SELECT * FROM task_analytics WHERE timestamp BETWEEN :startTime AND :endTime ORDER BY timestamp DESC")
    suspend fun getAnalyticsForPeriod(startTime: Long, endTime: Long): List<TaskAnalytics>

    @Query("SELECT * FROM productivity_metrics WHERE date = :date")
    suspend fun getMetrics(date: String): ProductivityMetrics?

    @Query("SELECT * FROM productivity_metrics ORDER BY date DESC LIMIT :limit")
    suspend fun getRecentMetrics(limit: Int = 30): List<ProductivityMetrics>

    @Query("SELECT * FROM task_analytics WHERE taskId = :taskId ORDER BY timestamp DESC")
    suspend fun getAnalyticsForTask(taskId: Int): List<TaskAnalytics>

    @Query("DELETE FROM task_analytics WHERE timestamp < :cutoffTime")
    suspend fun cleanupOldAnalytics(cutoffTime: Long)

    @Query("""
        SELECT action, COUNT(*) as count 
        FROM task_analytics 
        WHERE timestamp BETWEEN :startTime AND :endTime 
        GROUP BY action
    """)
    suspend fun getActionCounts(startTime: Long, endTime: Long): List<ActionCount>
}

data class ActionCount(
    val action: String,
    val count: Int
)
```

## Step 2: Smart Scheduling Assistant

### 2.1 Scheduling Engine

```kotlin
// File: app/src/main/java/com/example/dailyplanner/scheduling/SmartScheduler.kt

package com.example.dailyplanner.scheduling

import android.content.Context
import com.example.dailyplanner.EnhancedTask
import com.example.dailyplanner.analytics.AnalyticsService
import java.util.*
import kotlin.math.*

class SmartScheduler(
    private val context: Context,
    private val analyticsService: AnalyticsService
) {

    data class SchedulingSuggestion(
        val task: EnhancedTask,
        val suggestedTime: Long,
        val reasoning: String,
        val confidence: Float,
        val alternativeSlots: List<TimeSlot> = emptyList()
    )

    data class TimeSlot(
        val startTime: Long,
        val endTime: Long,
        val suitabilityScore: Float,
        val reason: String
    )

    data class UserPreferences(
        val workingHours: Pair<Int, Int> = 9 to 17, // 9 AM to 5 PM
        val preferredBreakDuration: Int = 15, // minutes
        val maxTasksPerDay: Int = 10,
        val focusSessionDuration: Int = 90, // minutes
        val preferredTaskOrder: TaskOrderPreference = TaskOrderPreference.PRIORITY_FIRST
    )

    enum class TaskOrderPreference {
        PRIORITY_FIRST,
        DURATION_SHORTEST_FIRST,
        DEADLINE_FIRST,
        CATEGORY_GROUPED
    }

    suspend fun generateDailySchedule(
        date: String,
        existingTasks: List<EnhancedTask>,
        preferences: UserPreferences = UserPreferences()
    ): List<SchedulingSuggestion> {
        
        val unscheduledTasks = existingTasks.filter { it.dueDate == null || it.reminderTime == null }
        val scheduledTasks = existingTasks.filter { it.dueDate != null && it.reminderTime != null }
        
        // Get available time slots for the day
        val availableSlots = calculateAvailableSlots(date, scheduledTasks, preferences)
        
        // Sort tasks based on preferences and analytics
        val sortedTasks = sortTasksIntelligently(unscheduledTasks, preferences)
        
        val suggestions = mutableListOf<SchedulingSuggestion>()
        val usedSlots = mutableListOf<TimeSlot>()
        
        for (task in sortedTasks) {
            val suggestion = findOptimalSlot(task, availableSlots, usedSlots, preferences)
            if (suggestion != null) {
                suggestions.add(suggestion)
                usedSlots.add(TimeSlot(
                    suggestion.suggestedTime,
                    suggestion.suggestedTime + (task.estimatedDuration * 60 * 1000),
                    1.0f,
                    "Used"
                ))
            }
        }
        
        return suggestions
    }

    private fun calculateAvailableSlots(
        date: String,
        scheduledTasks: List<EnhancedTask>,
        preferences: UserPreferences
    ): List<TimeSlot> {
        val calendar = Calendar.getInstance()
        val dateFormat = java.text.SimpleDateFormat("yyyy-MM-dd", Locale.getDefault())
        calendar.time = dateFormat.parse(date) ?: Date()
        
        // Set working hours
        val workStart = calendar.clone() as Calendar
        workStart.set(Calendar.HOUR_OF_DAY, preferences.workingHours.first)
        workStart.set(Calendar.MINUTE, 0)
        
        val workEnd = calendar.clone() as Calendar
        workEnd.set(Calendar.HOUR_OF_DAY, preferences.workingHours.second)
        workEnd.set(Calendar.MINUTE, 0)
        
        val slots = mutableListOf<TimeSlot>()
        val busyTimes = scheduledTasks.map { task ->
            val start = task.reminderTime ?: task.dueDate ?: 0
            val end = start + (task.estimatedDuration * 60 * 1000)
            start to end
        }.sortedBy { it.first }
        
        // Find gaps between busy times
        var currentTime = workStart.timeInMillis
        
        for ((busyStart, busyEnd) in busyTimes) {
            if (busyStart > currentTime) {
                // Found a gap
                val slotDuration = busyStart - currentTime
                if (slotDuration >= 30 * 60 * 1000) { // At least 30 minutes
                    slots.add(TimeSlot(
                        currentTime,
                        busyStart,
                        calculateSlotSuitability(currentTime, slotDuration),
                        "Available slot"
                    ))
                }
            }
            currentTime = maxOf(currentTime, busyEnd)
        }
        
        // Add final slot if there's time left
        if (currentTime < workEnd.timeInMillis) {
            slots.add(TimeSlot(
                currentTime,
                workEnd.timeInMillis,
                calculateSlotSuitability(currentTime, workEnd.timeInMillis - currentTime),
                "End of day slot"
            ))
        }
        
        return slots
    }

    private fun calculateSlotSuitability(startTime: Long, duration: Long): Float {
        val calendar = Calendar.getInstance()
        calendar.timeInMillis = startTime
        val hour = calendar.get(Calendar.HOUR_OF_DAY)
        
        // Peak productivity hours get higher scores
        val hourScore = when (hour) {
            in 9..11 -> 1.0f  // Morning peak
            in 14..16 -> 0.9f // Afternoon peak
            in 8..8, in 12..13 -> 0.7f // Decent times
            else -> 0.4f // Less optimal times
        }
        
        // Longer slots are better for complex tasks
        val durationScore = minOf(1.0f, duration / (2 * 60 * 60 * 1000f)) // 2 hours = max score
        
        return (hourScore + durationScore) / 2f
    }

    private suspend fun sortTasksIntelligently(
        tasks: List<EnhancedTask>,
        preferences: UserPreferences
    ): List<EnhancedTask> {
        
        return when (preferences.preferredTaskOrder) {
            TaskOrderPreference.PRIORITY_FIRST -> {
                tasks.sortedWith(compareByDescending<EnhancedTask> { it.priority }
                    .thenBy { it.estimatedDuration })
            }
            TaskOrderPreference.DURATION_SHORTEST_FIRST -> {
                tasks.sortedBy { it.estimatedDuration }
            }
            TaskOrderPreference.DEADLINE_FIRST -> {
                tasks.sortedWith(compareBy<EnhancedTask> { it.dueDate ?: Long.MAX_VALUE }
                    .thenByDescending { it.priority })
            }
            TaskOrderPreference.CATEGORY_GROUPED -> {
                tasks.sortedWith(compareBy<EnhancedTask> { it.category }
                    .thenByDescending { it.priority })
            }
        }
    }

    private suspend fun findOptimalSlot(
        task: EnhancedTask,
        availableSlots: List<TimeSlot>,
        usedSlots: List<TimeSlot>,
        preferences: UserPreferences
    ): SchedulingSuggestion? {
        
        val taskDurationMs = task.estimatedDuration * 60 * 1000L
        
        val suitableSlots = availableSlots.filter { slot ->
            val slotDuration = slot.endTime - slot.startTime
            slotDuration >= taskDurationMs && !overlapsWithUsedSlots(slot, usedSlots, taskDurationMs)
        }
        
        if (suitableSlots.isEmpty()) return null
        
        // Score each slot for this specific task
        val scoredSlots = suitableSlots.map { slot ->
            val score = calculateTaskSlotScore(task, slot)
            slot to score
        }.sortedByDescending { it.second }
        
        val bestSlot = scoredSlots.first().first
        val bestScore = scoredSlots.first().second
        
        val reasoning = generateSchedulingReasoning(task, bestSlot, bestScore)
        
        return SchedulingSuggestion(
            task = task,
            suggestedTime = bestSlot.startTime,
            reasoning = reasoning,
            confidence = bestScore,
            alternativeSlots = scoredSlots.drop(1).take(2).map { it.first }
        )
    }

    private fun calculateTaskSlotScore(task: EnhancedTask, slot: TimeSlot): Float {
        var score = slot.suitabilityScore
        
        // Adjust based on task category and time of day
        val calendar = Calendar.getInstance()
        calendar.timeInMillis = slot.startTime
        val hour = calendar.get(Calendar.HOUR_OF_DAY)
        
        when (task.category.lowercase()) {
            "work" -> {
                if (hour in 9..17) score += 0.2f
            }
            "personal" -> {
                if (hour in 18..21 || hour in 7..8) score += 0.2f
            }
            "health", "exercise" -> {
                if (hour in 6..8 || hour in 17..19) score += 0.3f
            }
            "learning", "study" -> {
                if (hour in 9..11 || hour in 14..16) score += 0.2f
            }
        }
        
        // High priority tasks should get better slots
        score += (task.priority - 3) * 0.1f
        
        return minOf(1.0f, score)
    }

    private fun overlapsWithUsedSlots(
        slot: TimeSlot,
        usedSlots: List<TimeSlot>,
        taskDuration: Long
    ): Boolean {
        val taskEnd = slot.startTime + taskDuration
        
        return usedSlots.any { used ->
            !(taskEnd <= used.startTime || slot.startTime >= used.endTime)
        }
    }

    private fun generateSchedulingReasoning(
        task: EnhancedTask,
        slot: TimeSlot,
        score: Float
    ): String {
        val calendar = Calendar.getInstance()
        calendar.timeInMillis = slot.startTime
        val hour = calendar.get(Calendar.HOUR_OF_DAY)
        val timeFormat = java.text.SimpleDateFormat("h:mm a", Locale.getDefault())
        val timeStr = timeFormat.format(Date(slot.startTime))
        
        val reasons = mutableListOf<String>()
        
        when {
            hour in 9..11 -> reasons.add("morning peak productivity")
            hour in 14..16 -> reasons.add("afternoon focus time")
            hour in 18..21 -> reasons.add("evening personal time")
        }
        
        when (task.category.lowercase()) {
            "work" -> if (hour in 9..17) reasons.add("during work hours")
            "health", "exercise" -> if (hour in 6..8 || hour in 17..19) reasons.add("optimal exercise time")
            "personal" -> if (hour !in 9..17) reasons.add("personal time")
        }
        
        if (task.priority >= 4) reasons.add("high priority task")
        if (task.estimatedDuration <= 30) reasons.add("quick task")
        
        val reasonText = if (reasons.isNotEmpty()) {
            "Scheduled for $timeStr based on ${reasons.joinToString(", ")}."
        } else {
            "Scheduled for $timeStr as an available time slot."
        }
        
        return reasonText
    }
}
```

## Step 3: Voice Enhancement

### 3.1 Advanced Voice Service

```kotlin
// File: app/src/main/java/com/example/dailyplanner/voice/AdvancedVoiceService.kt

package com.example.dailyplanner.voice

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.SpeechRecognizer
import android.speech.RecognizerIntent
import android.content.Intent
import android.os.Bundle
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

class AdvancedVoiceService(private val context: Context) {

    private var textToSpeech: TextToSpeech? = null
    private var speechRecognizer: SpeechRecognizer? = null
    
    data class VoiceCommand(
        val action: VoiceAction,
        val parameters: Map<String, String>,
        val confidence: Float
    )
    
    enum class VoiceAction {
        CREATE_TASK,
        COMPLETE_TASK,
        DELETE_TASK,
        LIST_TASKS,
        SCHEDULE_TASK,
        SET_REMINDER,
        GET_ANALYTICS,
        UNKNOWN
    }
    
    suspend fun initializeTextToSpeech(): Boolean {
        return suspendCancellableCoroutine { continuation ->
            textToSpeech = TextToSpeech(context) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    continuation.resume(true)
                } else {
                    continuation.resume(false)
                }
            }
        }
    }
    
    suspend fun speakText(text: String, priority: Int = TextToSpeech.QUEUE_FLUSH) {
        textToSpeech?.speak(text, priority, null, null)
    }
    
    suspend fun parseVoiceCommand(spokenText: String): VoiceCommand {
        val lowerText = spokenText.lowercase()
        
        return when {
            containsKeywords(lowerText, listOf("create", "add", "new task", "remind me")) -> {
                VoiceCommand(
                    action = VoiceAction.CREATE_TASK,
                    parameters = extractTaskParameters(spokenText),
                    confidence = calculateConfidence(lowerText, VoiceAction.CREATE_TASK)
                )
            }
            containsKeywords(lowerText, listOf("complete", "done", "finished", "mark as complete")) -> {
                VoiceCommand(
                    action = VoiceAction.COMPLETE_TASK,
                    parameters = extractTaskIdentifier(spokenText),
                    confidence = calculateConfidence(lowerText, VoiceAction.COMPLETE_TASK)
                )
            }
            containsKeywords(lowerText, listOf("delete", "remove", "cancel")) -> {
                VoiceCommand(
                    action = VoiceAction.DELETE_TASK,
                    parameters = extractTaskIdentifier(spokenText),
                    confidence = calculateConfidence(lowerText, VoiceAction.DELETE_TASK)
                )
            }
            containsKeywords(lowerText, listOf("list", "show", "what tasks", "my tasks")) -> {
                VoiceCommand(
                    action = VoiceAction.LIST_TASKS,
                    parameters = extractListParameters(spokenText),
                    confidence = calculateConfidence(lowerText, VoiceAction.LIST_TASKS)
                )
            }
            containsKeywords(lowerText, listOf("schedule", "when should", "plan")) -> {
                VoiceCommand(
                    action = VoiceAction.SCHEDULE_TASK,
                    parameters = extractScheduleParameters(spokenText),
                    confidence = calculateConfidence(lowerText, VoiceAction.SCHEDULE_TASK)
                )
            }
            containsKeywords(lowerText, listOf("analytics", "productivity", "how am i doing", "progress")) -> {
                VoiceCommand(
                    action = VoiceAction.GET_ANALYTICS,
                    parameters = extractAnalyticsParameters(spokenText),
                    confidence = calculateConfidence(lowerText, VoiceAction.GET_ANALYTICS)
                )
            }
            else -> {
                VoiceCommand(
                    action = VoiceAction.UNKNOWN,
                    parameters = emptyMap(),
                    confidence = 0.0f
                )
            }
        }
    }
    
    private fun containsKeywords(text: String, keywords: List<String>): Boolean {
        return keywords.any { keyword -> text.contains(keyword) }
    }
    
    private fun extractTaskParameters(spokenText: String): Map<String, String> {
        val params = mutableMapOf<String, String>()
        
        // Extract task title (usually after "to" or "that")
        val taskTitleRegex = """(?:to|that)\s+(.+?)(?:\s+(?:at|on|by|every|daily|weekly)\s|$)""".toRegex(RegexOption.IGNORE_CASE)
        val titleMatch = taskTitleRegex.find(spokenText)
        if (titleMatch != null) {
            params["title"] = titleMatch.groupValues[1].trim()
        }
        
        // Extract time expressions
        val timeRegex = """(?:at|by)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm|AM|PM)?)""".toRegex(RegexOption.IGNORE_CASE)
        val timeMatch = timeRegex.find(spokenText)
        if (timeMatch != null) {
            params["time"] = timeMatch.groupValues[1].trim()
        }
        
        // Extract date expressions
        val dateRegex = """(?:on|by)\s+(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week)""".toRegex(RegexOption.IGNORE_CASE)
        val dateMatch = dateRegex.find(spokenText)
        if (dateMatch != null) {
            params["date"] = dateMatch.groupValues[1].trim()
        }
        
        // Extract recurrence
        val recurrenceRegex = """(daily|weekly|monthly|every day|every week|every month)""".toRegex(RegexOption.IGNORE_CASE)
        val recurrenceMatch = recurrenceRegex.find(spokenText)
        if (recurrenceMatch != null) {
            params["recurrence"] = recurrenceMatch.groupValues[1].trim()
        }
        
        return params
    }
    
    private fun extractTaskIdentifier(spokenText: String): Map<String, String> {
        val params = mutableMapOf<String, String>()
        
        // Try to extract task title or ID
        val taskRegex = """(?:task|the)\s+(.+?)(?:\s+(?:task|item)|$)""".toRegex(RegexOption.IGNORE_CASE)
        val taskMatch = taskRegex.find(spokenText)
        if (taskMatch != null) {
            params["identifier"] = taskMatch.groupValues[1].trim()
        }
        
        return params
    }
    
    private fun extractListParameters(spokenText: String): Map<String, String> {
        val params = mutableMapOf<String, String>()
        
        when {
            spokenText.contains("today", ignoreCase = true) -> params["filter"] = "today"
            spokenText.contains("tomorrow", ignoreCase = true) -> params["filter"] = "tomorrow"
            spokenText.contains("week", ignoreCase = true) -> params["filter"] = "week"
            spokenText.contains("completed", ignoreCase = true) -> params["filter"] = "completed"
            spokenText.contains("pending", ignoreCase = true) -> params["filter"] = "pending"
        }
        
        return params
    }
    
    private fun extractScheduleParameters(spokenText: String): Map<String, String> {
        val params = mutableMapOf<String, String>()
        
        // Extract task to schedule
        val taskRegex = """schedule\s+(.+?)(?:\s+for|$)""".toRegex(RegexOption.IGNORE_CASE)
        val taskMatch = taskRegex.find(spokenText)
        if (taskMatch != null) {
            params["task"] = taskMatch.groupValues[1].trim()
        }
        
        return params
    }
    
    private fun extractAnalyticsParameters(spokenText: String): Map<String, String> {
        val params = mutableMapOf<String, String>()
        
        when {
            spokenText.contains("week", ignoreCase = true) -> params["period"] = "week"
            spokenText.contains("month", ignoreCase = true) -> params["period"] = "month"
            spokenText.contains("productivity", ignoreCase = true) -> params["type"] = "productivity"
            spokenText.contains("completion", ignoreCase = true) -> params["type"] = "completion"
            else -> params["period"] = "week"
        }
        
        return params
    }
    
    private fun calculateConfidence(text: String, action: VoiceAction): Float {
        val keywords = when (action) {
            VoiceAction.CREATE_TASK -> listOf("create", "add", "new", "remind")
            VoiceAction.COMPLETE_TASK -> listOf("complete", "done", "finished", "mark")
            VoiceAction.DELETE_TASK -> listOf("delete", "remove", "cancel")
            VoiceAction.LIST_TASKS -> listOf("list", "show", "tasks")
            VoiceAction.SCHEDULE_TASK -> listOf("schedule", "plan", "when")
            VoiceAction.GET_ANALYTICS -> listOf("analytics", "productivity", "progress")
            VoiceAction.UNKNOWN -> emptyList()
        }
        
        val matchedKeywords = keywords.count { text.contains(it) }
        return if (keywords.isNotEmpty()) {
            (matchedKeywords.toFloat() / keywords.size).coerceAtMost(1.0f)
        } else {
            0.0f
        }
    }
    
    fun cleanup() {
        textToSpeech?.shutdown()
        speechRecognizer?.destroy()
    }
}
```

## Implementation Checklist for Phase 2

### Analytics Implementation
- [ ] Create analytics data models
- [ ] Implement AnalyticsService
- [ ] Create AnalyticsDao
- [ ] Add analytics database tables
- [ ] Create analytics UI components
- [ ] Test analytics calculations

### Smart Scheduling Implementation
- [ ] Create SmartScheduler class
- [ ] Implement scheduling algorithms
- [ ] Add user preferences management
- [ ] Create scheduling UI
- [ ] Test scheduling suggestions

### Voice Enhancement Implementation
- [ ] Create AdvancedVoiceService
- [ ] Implement voice command parsing
- [ ] Add continuous conversation support
- [ ] Create voice UI components
- [ ] Test voice recognition accuracy

### Integration Testing
- [ ] Test analytics with real data
- [ ] Validate scheduling suggestions
- [ ] Test voice command accuracy
- [ ] Performance testing
- [ ] User acceptance testing

This completes Phase 2 implementation guide. The next phase will cover predictive features, collaboration, and document recognition.

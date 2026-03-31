# Phase 3 Implementation Guide: Advanced Intelligence & Integration

## Overview
This guide covers implementing predictive features, collaboration tools, document recognition, and external integrations.

## Step 1: Predictive Features & Machine Learning

### 1.1 Task Prediction Model

```kotlin
// File: app/src/main/java/com/example/dailyplanner/ml/TaskPredictionModel.kt

package com.example.dailyplanner.ml

import android.content.Context
import org.tensorflow.lite.Interpreter
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.io.FileInputStream
import java.nio.channels.FileChannel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class TaskPredictionModel(private val context: Context) {

    private var interpreter: Interpreter? = null
    private val inputSize = 10 // Number of features
    private val outputSize = 4 // Predicted: duration, priority, completion_probability, optimal_hour

    data class TaskFeatures(
        val category: Int, // Encoded category (0-10)
        val priority: Int, // 1-5
        val estimatedDuration: Float, // In hours
        val dayOfWeek: Int, // 1-7
        val hourOfDay: Int, // 0-23
        val userProductivityScore: Float, // 0-1
        val taskComplexity: Float, // Derived from title/description length
        val recurringTask: Int, // 0 or 1
        val timeToDeadline: Float, // In days
        val userStressLevel: Float // Estimated 0-1
    )

    data class TaskPrediction(
        val predictedDuration: Float, // In minutes
        val suggestedPriority: Int, // 1-5
        val completionProbability: Float, // 0-1
        val optimalStartHour: Int, // 0-23
        val confidence: Float // 0-1
    )

    suspend fun initializeModel(): Boolean {
        return withContext(Dispatchers.IO) {
            try {
                val modelFile = loadModelFile("task_prediction_model.tflite")
                interpreter = Interpreter(modelFile)
                true
            } catch (e: Exception) {
                false
            }
        }
    }

    suspend fun predictTaskMetrics(features: TaskFeatures): TaskPrediction? {
        return withContext(Dispatchers.IO) {
            try {
                val inputBuffer = ByteBuffer.allocateDirect(inputSize * 4)
                inputBuffer.order(ByteOrder.nativeOrder())

                // Normalize and add features
                inputBuffer.putFloat(features.category / 10f)
                inputBuffer.putFloat(features.priority / 5f)
                inputBuffer.putFloat(features.estimatedDuration / 8f) // Max 8 hours
                inputBuffer.putFloat(features.dayOfWeek / 7f)
                inputBuffer.putFloat(features.hourOfDay / 24f)
                inputBuffer.putFloat(features.userProductivityScore)
                inputBuffer.putFloat(features.taskComplexity)
                inputBuffer.putFloat(features.recurringTask.toFloat())
                inputBuffer.putFloat(features.timeToDeadline / 30f) // Max 30 days
                inputBuffer.putFloat(features.userStressLevel)

                val outputBuffer = ByteBuffer.allocateDirect(outputSize * 4)
                outputBuffer.order(ByteOrder.nativeOrder())

                interpreter?.run(inputBuffer, outputBuffer)
                outputBuffer.rewind()

                val predictedDuration = outputBuffer.float * 480f // Max 8 hours in minutes
                val suggestedPriority = (outputBuffer.float * 5f).toInt().coerceIn(1, 5)
                val completionProbability = outputBuffer.float
                val optimalStartHour = (outputBuffer.float * 24f).toInt().coerceIn(0, 23)

                // Calculate confidence based on model uncertainty
                val confidence = calculatePredictionConfidence(features, predictedDuration, completionProbability)

                TaskPrediction(
                    predictedDuration = predictedDuration,
                    suggestedPriority = suggestedPriority,
                    completionProbability = completionProbability,
                    optimalStartHour = optimalStartHour,
                    confidence = confidence
                )
            } catch (e: Exception) {
                null
            }
        }
    }

    private fun loadModelFile(filename: String): ByteBuffer {
        val fileDescriptor = context.assets.openFd(filename)
        val inputStream = FileInputStream(fileDescriptor.fileDescriptor)
        val fileChannel = inputStream.channel
        val startOffset = fileDescriptor.startOffset
        val declaredLength = fileDescriptor.declaredLength
        return fileChannel.map(FileChannel.MapMode.READ_ONLY, startOffset, declaredLength)
    }

    private fun calculatePredictionConfidence(
        features: TaskFeatures,
        predictedDuration: Float,
        completionProbability: Float
    ): Float {
        var confidence = 0.7f // Base confidence

        // Adjust based on feature quality
        if (features.estimatedDuration > 0) confidence += 0.1f
        if (features.priority > 0) confidence += 0.1f
        if (features.timeToDeadline > 0) confidence += 0.1f

        // Adjust based on prediction reasonableness
        if (predictedDuration in 5f..480f) confidence += 0.05f
        if (completionProbability in 0.1f..0.9f) confidence += 0.05f

        return confidence.coerceIn(0f, 1f)
    }

    fun cleanup() {
        interpreter?.close()
    }
}
```

### 1.2 Stress Level Predictor

```kotlin
// File: app/src/main/java/com/example/dailyplanner/ml/StressPredictor.kt

package com.example.dailyplanner.ml

import com.example.dailyplanner.EnhancedTask
import com.example.dailyplanner.analytics.ProductivityMetrics
import java.util.*
import kotlin.math.*

class StressPredictor {

    data class StressIndicators(
        val overloadScore: Float, // 0-1 (high = overloaded)
        val deadlineStress: Float, // 0-1 (high = many approaching deadlines)
        val completionStress: Float, // 0-1 (high = low completion rate)
        val workloadImbalance: Float, // 0-1 (high = uneven workload)
        val overallStressLevel: Float // 0-1 (combined stress level)
    )

    data class StressAlert(
        val level: StressLevel,
        val message: String,
        val suggestions: List<String>,
        val urgency: Int // 1-5
    )

    enum class StressLevel {
        LOW, MODERATE, HIGH, CRITICAL
    }

    fun calculateStressIndicators(
        upcomingTasks: List<EnhancedTask>,
        recentMetrics: List<ProductivityMetrics>,
        currentTime: Long = System.currentTimeMillis()
    ): StressIndicators {

        val overloadScore = calculateOverloadScore(upcomingTasks, currentTime)
        val deadlineStress = calculateDeadlineStress(upcomingTasks, currentTime)
        val completionStress = calculateCompletionStress(recentMetrics)
        val workloadImbalance = calculateWorkloadImbalance(upcomingTasks)

        val overallStressLevel = calculateOverallStress(
            overloadScore, deadlineStress, completionStress, workloadImbalance
        )

        return StressIndicators(
            overloadScore = overloadScore,
            deadlineStress = deadlineStress,
            completionStress = completionStress,
            workloadImbalance = workloadImbalance,
            overallStressLevel = overallStressLevel
        )
    }

    private fun calculateOverloadScore(tasks: List<EnhancedTask>, currentTime: Long): Float {
        val next7Days = currentTime + (7 * 24 * 60 * 60 * 1000L)
        val upcomingTasks = tasks.filter { task ->
            val dueDate = task.dueDate ?: task.reminderTime ?: Long.MAX_VALUE
            dueDate in currentTime..next7Days && !task.isCompleted
        }

        val totalWorkload = upcomingTasks.sumOf { it.estimatedDuration }
        val availableHours = 7 * 8 * 60 // 7 days * 8 hours * 60 minutes

        return (totalWorkload.toFloat() / availableHours).coerceIn(0f, 1f)
    }

    private fun calculateDeadlineStress(tasks: List<EnhancedTask>, currentTime: Long): Float {
        val urgentTasks = tasks.filter { task ->
            val dueDate = task.dueDate ?: return@filter false
            val timeToDeadline = dueDate - currentTime
            timeToDeadline in 0..(24 * 60 * 60 * 1000L) && !task.isCompleted // Within 24 hours
        }

        val highPriorityUrgent = urgentTasks.count { it.priority >= 4 }
        val totalUrgent = urgentTasks.size

        return when {
            totalUrgent == 0 -> 0f
            highPriorityUrgent >= 3 -> 1f
            totalUrgent >= 5 -> 0.8f
            totalUrgent >= 3 -> 0.6f
            else -> 0.3f
        }
    }

    private fun calculateCompletionStress(recentMetrics: List<ProductivityMetrics>): Float {
        if (recentMetrics.isEmpty()) return 0.5f

        val recent3Days = recentMetrics.take(3)
        val averageCompletionRate = recent3Days.map { metrics ->
            if (metrics.tasksCreated > 0) {
                metrics.tasksCompleted.toFloat() / metrics.tasksCreated
            } else 0f
        }.average()

        return (1f - averageCompletionRate.toFloat()).coerceIn(0f, 1f)
    }

    private fun calculateWorkloadImbalance(tasks: List<EnhancedTask>): Float {
        val tasksByDay = tasks.filter { !it.isCompleted }
            .groupBy { task ->
                val calendar = Calendar.getInstance()
                calendar.timeInMillis = task.dueDate ?: task.reminderTime ?: System.currentTimeMillis()
                calendar.get(Calendar.DAY_OF_YEAR)
            }

        if (tasksByDay.size <= 1) return 0f

        val dailyWorkloads = tasksByDay.values.map { dayTasks ->
            dayTasks.sumOf { it.estimatedDuration }
        }

        val mean = dailyWorkloads.average()
        val variance = dailyWorkloads.map { (it - mean).pow(2) }.average()
        val standardDeviation = sqrt(variance)

        // High standard deviation indicates imbalanced workload
        return (standardDeviation / (mean + 1)).toFloat().coerceIn(0f, 1f)
    }

    private fun calculateOverallStress(
        overload: Float,
        deadline: Float,
        completion: Float,
        imbalance: Float
    ): Float {
        // Weighted combination of stress factors
        return (overload * 0.3f + deadline * 0.35f + completion * 0.25f + imbalance * 0.1f)
            .coerceIn(0f, 1f)
    }

    fun generateStressAlert(indicators: StressIndicators): StressAlert? {
        val level = when {
            indicators.overallStressLevel >= 0.8f -> StressLevel.CRITICAL
            indicators.overallStressLevel >= 0.6f -> StressLevel.HIGH
            indicators.overallStressLevel >= 0.4f -> StressLevel.MODERATE
            else -> StressLevel.LOW
        }

        if (level == StressLevel.LOW) return null

        val suggestions = mutableListOf<String>()
        
        if (indicators.overloadScore > 0.7f) {
            suggestions.add("Consider delegating or postponing some tasks")
            suggestions.add("Break large tasks into smaller, manageable chunks")
        }
        
        if (indicators.deadlineStress > 0.7f) {
            suggestions.add("Focus on high-priority tasks approaching deadlines")
            suggestions.add("Consider renegotiating deadlines if possible")
        }
        
        if (indicators.completionStress > 0.6f) {
            suggestions.add("Review and simplify your daily task list")
            suggestions.add("Set more realistic expectations for task completion")
        }
        
        if (indicators.workloadImbalance > 0.6f) {
            suggestions.add("Redistribute tasks more evenly across days")
            suggestions.add("Schedule buffer time for unexpected tasks")
        }

        val message = when (level) {
            StressLevel.CRITICAL -> "⚠️ Critical stress level detected. Immediate action recommended."
            StressLevel.HIGH -> "⚡ High stress level. Consider reducing your workload."
            StressLevel.MODERATE -> "⚠️ Moderate stress detected. Plan ahead to avoid overload."
            StressLevel.LOW -> "" // Won't be used
        }

        return StressAlert(
            level = level,
            message = message,
            suggestions = suggestions,
            urgency = when (level) {
                StressLevel.CRITICAL -> 5
                StressLevel.HIGH -> 4
                StressLevel.MODERATE -> 3
                StressLevel.LOW -> 1
            }
        )
    }
}
```

## Step 2: Collaboration & Team Features

### 2.1 Team Management Models

```kotlin
// File: app/src/main/java/com/example/dailyplanner/collaboration/TeamModels.kt

package com.example.dailyplanner.collaboration

import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.ForeignKey

@Entity(tableName = "teams")
data class Team(
    @PrimaryKey
    val id: String,
    val name: String,
    val description: String,
    val createdBy: String,
    val createdAt: Long,
    val isActive: Boolean = true,
    val settings: String // JSON string for team settings
)

@Entity(
    tableName = "team_members",
    foreignKeys = [
        ForeignKey(
            entity = Team::class,
            parentColumns = ["id"],
            childColumns = ["teamId"],
            onDelete = ForeignKey.CASCADE
        )
    ]
)
data class TeamMember(
    @PrimaryKey(autoGenerate = true)
    val id: Int = 0,
    val teamId: String,
    val userId: String,
    val email: String,
    val role: String, // ADMIN, MEMBER, VIEWER
    val joinedAt: Long,
    val isActive: Boolean = true
)

@Entity(
    tableName = "shared_tasks",
    foreignKeys = [
        ForeignKey(
            entity = Team::class,
            parentColumns = ["id"],
            childColumns = ["teamId"],
            onDelete = ForeignKey.CASCADE
        )
    ]
)
data class SharedTask(
    @PrimaryKey(autoGenerate = true)
    val id: Int = 0,
    val teamId: String,
    val title: String,
    val description: String,
    val assignedTo: String?, // User ID
    val createdBy: String,
    val dueDate: Long?,
    val priority: Int,
    val status: String, // TODO, IN_PROGRESS, REVIEW, COMPLETED
    val createdAt: Long,
    val lastModified: Long,
    val comments: String // JSON array of comments
)

data class TaskComment(
    val id: String,
    val userId: String,
    val userName: String,
    val message: String,
    val timestamp: Long,
    val attachments: List<String> = emptyList()
)

data class TeamInvitation(
    val id: String,
    val teamId: String,
    val teamName: String,
    val invitedBy: String,
    val invitedEmail: String,
    val message: String,
    val createdAt: Long,
    val expiresAt: Long,
    val status: String // PENDING, ACCEPTED, REJECTED, EXPIRED
)
```

### 2.2 Collaboration Service

```kotlin
// File: app/src/main/java/com/example/dailyplanner/collaboration/CollaborationService.kt

package com.example.dailyplanner.collaboration

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.util.*

class CollaborationService(
    private val context: Context,
    private val teamDao: TeamDao,
    private val syncService: CloudSyncService
) {

    suspend fun createTeam(name: String, description: String, userId: String): Team {
        return withContext(Dispatchers.IO) {
            val teamId = UUID.randomUUID().toString()
            val team = Team(
                id = teamId,
                name = name,
                description = description,
                createdBy = userId,
                createdAt = System.currentTimeMillis(),
                settings = "{}"
            )
            
            // Create team locally
            teamDao.insertTeam(team)
            
            // Add creator as admin
            val creator = TeamMember(
                teamId = teamId,
                userId = userId,
                email = getCurrentUserEmail(),
                role = "ADMIN",
                joinedAt = System.currentTimeMillis()
            )
            teamDao.insertTeamMember(creator)
            
            // Sync to cloud
            syncService.syncTeamToCloud(team)
            
            team
        }
    }

    suspend fun inviteTeamMember(
        teamId: String,
        email: String,
        role: String,
        message: String,
        invitedBy: String
    ): TeamInvitation {
        return withContext(Dispatchers.IO) {
            val invitation = TeamInvitation(
                id = UUID.randomUUID().toString(),
                teamId = teamId,
                teamName = teamDao.getTeam(teamId)?.name ?: "Unknown Team",
                invitedBy = invitedBy,
                invitedEmail = email,
                message = message,
                createdAt = System.currentTimeMillis(),
                expiresAt = System.currentTimeMillis() + (7 * 24 * 60 * 60 * 1000L), // 7 days
                status = "PENDING"
            )
            
            // Send invitation via cloud service
            syncService.sendTeamInvitation(invitation)
            
            invitation
        }
    }

    suspend fun acceptInvitation(invitationId: String, userId: String): Boolean {
        return withContext(Dispatchers.IO) {
            try {
                val invitation = syncService.getInvitation(invitationId)
                if (invitation?.status == "PENDING" && invitation.expiresAt > System.currentTimeMillis()) {
                    val member = TeamMember(
                        teamId = invitation.teamId,
                        userId = userId,
                        email = invitation.invitedEmail,
                        role = "MEMBER", // Default role for invited users
                        joinedAt = System.currentTimeMillis()
                    )
                    
                    teamDao.insertTeamMember(member)
                    syncService.updateInvitationStatus(invitationId, "ACCEPTED")
                    syncService.syncTeamMemberToCloud(member)
                    
                    true
                } else {
                    false
                }
            } catch (e: Exception) {
                false
            }
        }
    }

    suspend fun assignTask(taskId: Int, assignedTo: String, assignedBy: String): Boolean {
        return withContext(Dispatchers.IO) {
            try {
                val task = teamDao.getSharedTask(taskId)
                if (task != null) {
                    val updatedTask = task.copy(
                        assignedTo = assignedTo,
                        lastModified = System.currentTimeMillis()
                    )
                    
                    teamDao.updateSharedTask(updatedTask)
                    
                    // Add assignment comment
                    addTaskComment(
                        taskId = taskId,
                        userId = assignedBy,
                        message = "Assigned task to $assignedTo"
                    )
                    
                    // Notify assigned user
                    syncService.sendTaskAssignmentNotification(updatedTask, assignedTo)
                    
                    true
                } else {
                    false
                }
            } catch (e: Exception) {
                false
            }
        }
    }

    suspend fun addTaskComment(taskId: Int, userId: String, message: String): TaskComment {
        return withContext(Dispatchers.IO) {
            val comment = TaskComment(
                id = UUID.randomUUID().toString(),
                userId = userId,
                userName = getUserName(userId),
                message = message,
                timestamp = System.currentTimeMillis()
            )
            
            val task = teamDao.getSharedTask(taskId)
            if (task != null) {
                val existingComments = parseComments(task.comments)
                val updatedComments = existingComments + comment
                
                val updatedTask = task.copy(
                    comments = serializeComments(updatedComments),
                    lastModified = System.currentTimeMillis()
                )
                
                teamDao.updateSharedTask(updatedTask)
                syncService.syncTaskToCloud(updatedTask)
                
                // Notify team members
                notifyTeamMembers(task.teamId, "New comment on task: ${task.title}")
            }
            
            comment
        }
    }

    suspend fun updateTaskStatus(taskId: Int, newStatus: String, userId: String): Boolean {
        return withContext(Dispatchers.IO) {
            try {
                val task = teamDao.getSharedTask(taskId)
                if (task != null) {
                    val updatedTask = task.copy(
                        status = newStatus,
                        lastModified = System.currentTimeMillis()
                    )
                    
                    teamDao.updateSharedTask(updatedTask)
                    
                    // Add status change comment
                    addTaskComment(
                        taskId = taskId,
                        userId = userId,
                        message = "Changed status to $newStatus"
                    )
                    
                    syncService.syncTaskToCloud(updatedTask)
                    
                    true
                } else {
                    false
                }
            } catch (e: Exception) {
                false
            }
        }
    }

    suspend fun getTeamProductivity(teamId: String, days: Int = 7): TeamProductivityReport {
        return withContext(Dispatchers.IO) {
            val endTime = System.currentTimeMillis()
            val startTime = endTime - (days * 24 * 60 * 60 * 1000L)
            
            val tasks = teamDao.getTeamTasksInPeriod(teamId, startTime, endTime)
            val members = teamDao.getTeamMembers(teamId)
            
            val memberStats = members.map { member ->
                val memberTasks = tasks.filter { it.assignedTo == member.userId }
                val completed = memberTasks.count { it.status == "COMPLETED" }
                val total = memberTasks.size
                
                MemberProductivityStats(
                    userId = member.userId,
                    email = member.email,
                    tasksAssigned = total,
                    tasksCompleted = completed,
                    completionRate = if (total > 0) completed.toFloat() / total else 0f
                )
            }
            
            val totalTasks = tasks.size
            val completedTasks = tasks.count { it.status == "COMPLETED" }
            val overdueTasks = tasks.count { task ->
                task.dueDate != null && task.dueDate < System.currentTimeMillis() && task.status != "COMPLETED"
            }
            
            TeamProductivityReport(
                teamId = teamId,
                period = days,
                totalTasks = totalTasks,
                completedTasks = completedTasks,
                overdueTasks = overdueTasks,
                teamCompletionRate = if (totalTasks > 0) completedTasks.toFloat() / totalTasks else 0f,
                memberStats = memberStats,
                generatedAt = System.currentTimeMillis()
            )
        }
    }

    private fun parseComments(commentsJson: String): List<TaskComment> {
        if (commentsJson.isEmpty()) return emptyList()
        
        return try {
            val jsonArray = JSONArray(commentsJson)
            val comments = mutableListOf<TaskComment>()
            
            for (i in 0 until jsonArray.length()) {
                val commentJson = jsonArray.getJSONObject(i)
                comments.add(
                    TaskComment(
                        id = commentJson.getString("id"),
                        userId = commentJson.getString("userId"),
                        userName = commentJson.getString("userName"),
                        message = commentJson.getString("message"),
                        timestamp = commentJson.getLong("timestamp")
                    )
                )
            }
            
            comments
        } catch (e: Exception) {
            emptyList()
        }
    }

    private fun serializeComments(comments: List<TaskComment>): String {
        val jsonArray = JSONArray()
        
        comments.forEach { comment ->
            val commentJson = JSONObject().apply {
                put("id", comment.id)
                put("userId", comment.userId)
                put("userName", comment.userName)
                put("message", comment.message)
                put("timestamp", comment.timestamp)
            }
            jsonArray.put(commentJson)
        }
        
        return jsonArray.toString()
    }

    private suspend fun notifyTeamMembers(teamId: String, message: String) {
        // Implementation for sending notifications to team members
        val members = teamDao.getTeamMembers(teamId)
        members.forEach { member ->
            syncService.sendNotificationToUser(member.userId, message)
        }
    }

    private fun getCurrentUserEmail(): String {
        // Implementation to get current user's email
        return "user@example.com" // Placeholder
    }

    private fun getUserName(userId: String): String {
        // Implementation to get user's display name
        return "User $userId" // Placeholder
    }
}

data class MemberProductivityStats(
    val userId: String,
    val email: String,
    val tasksAssigned: Int,
    val tasksCompleted: Int,
    val completionRate: Float
)

data class TeamProductivityReport(
    val teamId: String,
    val period: Int,
    val totalTasks: Int,
    val completedTasks: Int,
    val overdueTasks: Int,
    val teamCompletionRate: Float,
    val memberStats: List<MemberProductivityStats>,
    val generatedAt: Long
)
```

## Step 3: Document Recognition & OCR

### 3.1 Document Scanner Service

```kotlin
// File: app/src/main/java/com/example/dailyplanner/ocr/DocumentScannerService.kt

package com.example.dailyplanner.ocr

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume

class DocumentScannerService(private val context: Context) {

    private val textRecognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    data class ScannedDocument(
        val text: String,
        val confidence: Float,
        val extractedTasks: List<ExtractedTask>,
        val structuredData: Map<String, String>
    )

    data class ExtractedTask(
        val title: String,
        val description: String,
        val dueDate: String?,
        val priority: Int,
        val confidence: Float,
        val boundingBox: android.graphics.Rect?
    )

    suspend fun scanImageForText(imageUri: Uri): ScannedDocument? {
        return withContext(Dispatchers.IO) {
            try {
                val image = InputImage.fromFilePath(context, imageUri)
                val recognizedText = recognizeText(image)
                
                if (recognizedText != null) {
                    processScannedText(recognizedText)
                } else {
                    null
                }
            } catch (e: Exception) {
                null
            }
        }
    }

    suspend fun scanBitmapForText(bitmap: Bitmap): ScannedDocument? {
        return withContext(Dispatchers.IO) {
            try {
                val image = InputImage.fromBitmap(bitmap, 0)
                val recognizedText = recognizeText(image)
                
                if (recognizedText != null) {
                    processScannedText(recognizedText)
                } else {
                    null
                }
            } catch (e: Exception) {
                null
            }
        }
    }

    private suspend fun recognizeText(image: InputImage): com.google.mlkit.vision.text.Text? {
        return suspendCancellableCoroutine { continuation ->
            textRecognizer.process(image)
                .addOnSuccessListener { visionText ->
                    continuation.resume(visionText)
                }
                .addOnFailureListener { e ->
                    continuation.resume(null)
                }
        }
    }

    private fun processScannedText(visionText: com.google.mlkit.vision.text.Text): ScannedDocument {
        val fullText = visionText.text
        val extractedTasks = extractTasksFromText(visionText)
        val structuredData = extractStructuredData(fullText)
        
        val confidence = calculateOverallConfidence(visionText)
        
        return ScannedDocument(
            text = fullText,
            confidence = confidence,
            extractedTasks = extractedTasks,
            structuredData = structuredData
        )
    }

    private fun extractTasksFromText(visionText: com.google.mlkit.vision.text.Text): List<ExtractedTask> {
        val tasks = mutableListOf<ExtractedTask>()
        
        for (block in visionText.textBlocks) {
            for (line in block.lines) {
                val lineText = line.text
                val task = parseLineAsTask(lineText, line.boundingBox)
                if (task != null) {
                    tasks.add(task)
                }
            }
        }
        
        return tasks
    }

    private fun parseLineAsTask(text: String, boundingBox: android.graphics.Rect?): ExtractedTask? {
        val trimmedText = text.trim()
        
        // Skip if too short or doesn't look like a task
        if (trimmedText.length < 3) return null
        
        // Look for task indicators
        val taskIndicators = listOf(
            "todo", "task", "do", "remember", "remind", "call", "email", "meeting", 
            "appointment", "deadline", "due", "finish", "complete", "buy", "get"
        )
        
        val hasTaskIndicator = taskIndicators.any { indicator ->
            trimmedText.lowercase().contains(indicator)
        }
        
        // Look for bullet points or numbering
        val hasBulletPoint = trimmedText.matches(Regex("^[•\\-*\\d+.)].+"))
        
        // Look for checkbox patterns
        val hasCheckbox = trimmedText.matches(Regex("^\\[[ x]\\].+"))
        
        if (!hasTaskIndicator && !hasBulletPoint && !hasCheckbox) {
            return null
        }
        
        // Extract task components
        val title = extractTaskTitle(trimmedText)
        val description = extractTaskDescription(trimmedText, title)
        val dueDate = extractDueDate(trimmedText)
        val priority = extractPriority(trimmedText)
        
        val confidence = calculateTaskConfidence(trimmedText, hasTaskIndicator, hasBulletPoint, hasCheckbox)
        
        return ExtractedTask(
            title = title,
            description = description,
            dueDate = dueDate,
            priority = priority,
            confidence = confidence,
            boundingBox = boundingBox
        )
    }

    private fun extractTaskTitle(text: String): String {
        // Remove common prefixes
        var title = text
            .replace(Regex("^[•\\-*\\d+.)\\[\\] ]+"), "")
            .replace(Regex("^(todo|task|do|remember|remind)[:.]?\\s*", RegexOption.IGNORE_CASE), "")
            .trim()
        
        // Take the first sentence or up to first newline
        title = title.split(Regex("[.!?\\n]")).first().trim()
        
        // Limit length
        if (title.length > 100) {
            title = title.substring(0, 97) + "..."
        }
        
        return title.ifEmpty { "Untitled Task" }
    }

    private fun extractTaskDescription(fullText: String, title: String): String {
        val remaining = fullText.replace(title, "").trim()
        return if (remaining.length > 10) remaining else ""
    }

    private fun extractDueDate(text: String): String? {
        val datePatterns = listOf(
            Regex("(\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4})"), // MM/DD/YYYY or MM-DD-YYYY
            Regex("(\\d{4}[/-]\\d{1,2}[/-]\\d{1,2})"), // YYYY/MM/DD or YYYY-MM-DD
            Regex("(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)", RegexOption.IGNORE_CASE),
            Regex("(due|by|on)\\s+(\\w+\\s+\\d{1,2})", RegexOption.IGNORE_CASE)
        )
        
        for (pattern in datePatterns) {
            val match = pattern.find(text)
            if (match != null) {
                return match.groupValues[1]
            }
        }
        
        return null
    }

    private fun extractPriority(text: String): Int {
        val priorityKeywords = mapOf(
            "urgent" to 5,
            "important" to 4,
            "high" to 4,
            "critical" to 5,
            "asap" to 5,
            "low" to 2,
            "normal" to 3,
            "medium" to 3
        )
        
        for ((keyword, priority) in priorityKeywords) {
            if (text.lowercase().contains(keyword)) {
                return priority
            }
        }
        
        // Look for priority indicators like !, !!!, numbers
        val exclamationCount = text.count { it == '!' }
        if (exclamationCount >= 3) return 5
        if (exclamationCount >= 2) return 4
        if (exclamationCount >= 1) return 3
        
        return 3 // Default priority
    }

    private fun calculateTaskConfidence(
        text: String,
        hasTaskIndicator: Boolean,
        hasBulletPoint: Boolean,
        hasCheckbox: Boolean
    ): Float {
        var confidence = 0.3f // Base confidence
        
        if (hasTaskIndicator) confidence += 0.3f
        if (hasBulletPoint) confidence += 0.2f
        if (hasCheckbox) confidence += 0.3f
        
        // Boost confidence based on text structure
        if (text.contains(Regex("\\d{1,2}[/-]\\d{1,2}"))) confidence += 0.1f // Has date
        if (text.length in 10..100) confidence += 0.1f // Reasonable length
        if (text.contains(Regex("(call|email|meeting|buy|get|finish)", RegexOption.IGNORE_CASE))) {
            confidence += 0.1f // Action words
        }
        
        return confidence.coerceIn(0f, 1f)
    }

    private fun extractStructuredData(text: String): Map<String, String> {
        val data = mutableMapOf<String, String>()
        
        // Extract emails
        val emailPattern = Regex("[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}")
        val emails = emailPattern.findAll(text).map { it.value }.toList()
        if (emails.isNotEmpty()) {
            data["emails"] = emails.joinToString(", ")
        }
        
        // Extract phone numbers
        val phonePattern = Regex("\\b\\d{3}[-.\\s]?\\d{3}[-.\\s]?\\d{4}\\b")
        val phones = phonePattern.findAll(text).map { it.value }.toList()
        if (phones.isNotEmpty()) {
            data["phones"] = phones.joinToString(", ")
        }
        
        // Extract URLs
        val urlPattern = Regex("https?://[^\\s]+")
        val urls = urlPattern.findAll(text).map { it.value }.toList()
        if (urls.isNotEmpty()) {
            data["urls"] = urls.joinToString(", ")
        }
        
        // Extract times
        val timePattern = Regex("\\b\\d{1,2}:\\d{2}\\s*(am|pm|AM|PM)?\\b")
        val times = timePattern.findAll(text).map { it.value }.toList()
        if (times.isNotEmpty()) {
            data["times"] = times.joinToString(", ")
        }
        
        return data
    }

    private fun calculateOverallConfidence(visionText: com.google.mlkit.vision.text.Text): Float {
        if (visionText.textBlocks.isEmpty()) return 0f
        
        val totalConfidence = visionText.textBlocks.sumOf { block ->
            block.lines.sumOf { line -> 
                line.elements.sumOf { element -> 
                    1.0 // ML Kit doesn't provide confidence scores directly
                }
            }
        }
        
        val totalElements = visionText.textBlocks.sumOf { block ->
            block.lines.sumOf { line -> line.elements.size }
        }
        
        return if (totalElements > 0) {
            (totalConfidence / totalElements).toFloat().coerceIn(0f, 1f)
        } else {
            0f
        }
    }

    fun cleanup() {
        textRecognizer.close()
    }
}
```

### 3.2 Smart Document Import

```kotlin
// File: app/src/main/java/com/example/dailyplanner/ocr/SmartDocumentImporter.kt

package com.example.dailyplanner.ocr

import android.content.Context
import com.example.dailyplanner.EnhancedTask
import com.example.dailyplanner.EnhancedGeminiService
import com.example.dailyplanner.ParsedTaskResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.*

class SmartDocumentImporter(
    private val context: Context,
    private val documentScanner: DocumentScannerService,
    private val geminiService: EnhancedGeminiService
) {

    data class ImportResult(
        val success: Boolean,
        val importedTasks: List<EnhancedTask>,
        val skippedTasks: List<ExtractedTask>,
        val errors: List<String>,
        val confidence: Float
    )

    suspend fun importFromScannedDocument(
        scannedDocument: DocumentScannerService.ScannedDocument,
        defaultCategory: String = "Personal"
    ): ImportResult {
        return withContext(Dispatchers.IO) {
            val importedTasks = mutableListOf<EnhancedTask>()
            val skippedTasks = mutableListOf<ExtractedTask>()
            val errors = mutableListOf<String>()
            
            var totalConfidence = 0f
            var processedTasks = 0
            
            for (extractedTask in scannedDocument.extractedTasks) {
                try {
                    if (extractedTask.confidence >= 0.6f) { // Only process high-confidence tasks
                        val enhancedTask = convertToEnhancedTask(
                            extractedTask,
                            defaultCategory,
                            scannedDocument.structuredData
                        )
                        
                        if (enhancedTask != null) {
                            importedTasks.add(enhancedTask)
                            totalConfidence += extractedTask.confidence
                            processedTasks++
                        } else {
                            skippedTasks.add(extractedTask)
                            errors.add("Failed to convert task: ${extractedTask.title}")
                        }
                    } else {
                        skippedTasks.add(extractedTask)
                    }
                } catch (e: Exception) {
                    errors.add("Error processing task '${extractedTask.title}': ${e.message}")
                    skippedTasks.add(extractedTask)
                }
            }
            
            // Use AI to enhance and validate tasks
            val aiEnhancedTasks = enhanceTasksWithAI(importedTasks, scannedDocument.text)
            
            val averageConfidence = if (processedTasks > 0) {
                totalConfidence / processedTasks
            } else {
                0f
            }
            
            ImportResult(
                success = importedTasks.isNotEmpty(),
                importedTasks = aiEnhancedTasks,
                skippedTasks = skippedTasks,
                errors = errors,
                confidence = averageConfidence
            )
        }
    }

    private suspend fun convertToEnhancedTask(
        extractedTask: ExtractedTask,
        defaultCategory: String,
        structuredData: Map<String, String>
    ): EnhancedTask? {
        return try {
            val dueDate = parseDueDate(extractedTask.dueDate)
            val reminderTime = calculateReminderTime(dueDate)
            
            // Determine category based on content
            val category = determineCategory(extractedTask.title, extractedTask.description, defaultCategory)
            
            // Estimate duration based on task complexity
            val estimatedDuration = estimateTaskDuration(extractedTask.title, extractedTask.description)
            
            EnhancedTask(
                title = extractedTask.title,
                description = extractedTask.description,
                reminderTime = reminderTime,
                dueDate = dueDate,
                priority = extractedTask.priority,
                category = category,
                estimatedDuration = estimatedDuration,
                aiConfidence = extractedTask.confidence.toDouble(),
                originalInput = "Scanned from document",
                createdAt = System.currentTimeMillis(),
                lastModified = System.currentTimeMillis()
            )
        } catch (e: Exception) {
            null
        }
    }

    private fun parseDueDate(dueDateString: String?): Long? {
        if (dueDateString.isNullOrEmpty()) return null
        
        val dateFormats = listOf(
            "MM/dd/yyyy",
            "MM-dd-yyyy",
            "yyyy/MM/dd",
            "yyyy-MM-dd",
            "dd/MM/yyyy",
            "dd-MM-yyyy"
        )
        
        // Try parsing with different date formats
        for (format in dateFormats) {
            try {
                val sdf = SimpleDateFormat(format, Locale.getDefault())
                val date = sdf.parse(dueDateString)
                if (date != null) {
                    return date.time
                }
            } catch (e: Exception) {
                continue
            }
        }
        
        // Handle relative dates
        val today = Calendar.getInstance()
        when (dueDateString.lowercase()) {
            "today" -> return today.timeInMillis
            "tomorrow" -> {
                today.add(Calendar.DAY_OF_MONTH, 1)
                return today.timeInMillis
            }
            "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday" -> {
                val dayOfWeek = getDayOfWeek(dueDateString)
                if (dayOfWeek != -1) {
                    val nextOccurrence = getNextDayOfWeek(dayOfWeek)
                    return nextOccurrence
                }
            }
        }
        
        return null
    }

    private fun calculateReminderTime(dueDate: Long?): Long? {
        if (dueDate == null) return null
        
        // Set reminder 2 hours before due date, or 1 day before if due date is more than 2 days away
        val timeToDue = dueDate - System.currentTimeMillis()
        val twoDays = 2 * 24 * 60 * 60 * 1000L
        val twoHours = 2 * 60 * 60 * 1000L
        
        return if (timeToDue > twoDays) {
            dueDate - (24 * 60 * 60 * 1000L) // 1 day before
        } else {
            maxOf(dueDate - twoHours, System.currentTimeMillis() + (30 * 60 * 1000L)) // 2 hours before or 30 min from now
        }
    }

    private fun determineCategory(title: String, description: String, defaultCategory: String): String {
        val content = "$title $description".lowercase()
        
        val categoryKeywords = mapOf(
            "Work" to listOf("meeting", "project", "deadline", "report", "presentation", "client", "office", "email", "call"),
            "Health" to listOf("doctor", "appointment", "exercise", "gym", "medication", "checkup", "therapy"),
            "Shopping" to listOf("buy", "purchase", "store", "grocery", "shopping", "order"),
            "Finance" to listOf("pay", "bill", "bank", "money", "budget", "tax", "invoice"),
            "Travel" to listOf("flight", "hotel", "trip", "vacation", "travel", "booking"),
            "Learning" to listOf("study", "course", "learn", "read", "research", "training"),
            "Social" to listOf("friend", "family", "party", "event", "dinner", "birthday")
        )
        
        for ((category, keywords) in categoryKeywords) {
            if (keywords.any { keyword -> content.contains(keyword) }) {
                return category
            }
        }
        
        return defaultCategory
    }

    private fun estimateTaskDuration(title: String, description: String): Int {
        val content = "$title $description".lowercase()
        
        // Duration keywords and their estimated times (in minutes)
        val durationKeywords = mapOf(
            "quick" to 15,
            "brief" to 15,
            "short" to 20,
            "call" to 30,
            "meeting" to 60,
            "appointment" to 60,
            "review" to 45,
            "read" to 30,
            "write" to 60,
            "research" to 120,
            "project" to 180,
            "presentation" to 90
        )
        
        for ((keyword, duration) in durationKeywords) {
            if (content.contains(keyword)) {
                return duration
            }
        }
        
        // Base estimation on text length
        val textLength = content.length
        return when {
            textLength < 20 -> 15  // Very short tasks
            textLength < 50 -> 30  // Short tasks
            textLength < 100 -> 60 // Medium tasks
            else -> 90            // Longer tasks
        }
    }

    private suspend fun enhanceTasksWithAI(
        tasks: List<EnhancedTask>,
        originalText: String
    ): List<EnhancedTask> {
        return withContext(Dispatchers.IO) {
            val enhancedTasks = mutableListOf<EnhancedTask>()
            
            for (task in tasks) {
                try {
                    val prompt = """
                        Original scanned text: "$originalText"
                        
                        Extracted task: "${task.title}"
                        Description: "${task.description}"
                        
                        Please improve this task by:
                        1. Refining the title to be clear and actionable
                        2. Adding helpful details to the description
                        3. Suggesting appropriate tags
                        4. Validating the estimated duration
                        
                        Respond with improved task details.
                    """.trimIndent()
                    
                    when (val result = geminiService.parseComplexTask(prompt)) {
                        is ParsedTaskResult.Success -> {
                            val aiTask = result.tasks.firstOrNull()
                            if (aiTask != null) {
                                enhancedTasks.add(
                                    task.copy(
                                        title = aiTask.title.ifEmpty { task.title },
                                        description = aiTask.description.ifEmpty { task.description },
                                        estimatedDuration = if (aiTask.estimatedDuration > 0) aiTask.estimatedDuration else task.estimatedDuration,
                                        tags = aiTask.tags.joinToString(","),
                                        aiConfidence = (task.aiConfidence + result.confidence) / 2
                                    )
                                )
                            } else {
                                enhancedTasks.add(task)
                            }
                        }
                        is ParsedTaskResult.Error -> {
                            enhancedTasks.add(task) // Keep original if AI enhancement fails
                        }
                    }
                } catch (e: Exception) {
                    enhancedTasks.add(task) // Keep original if enhancement fails
                }
            }
            
            enhancedTasks
        }
    }

    private fun getDayOfWeek(dayName: String): Int {
        return when (dayName.lowercase()) {
            "sunday" -> Calendar.SUNDAY
            "monday" -> Calendar.MONDAY
            "tuesday" -> Calendar.TUESDAY
            "wednesday" -> Calendar.WEDNESDAY
            "thursday" -> Calendar.THURSDAY
            "friday" -> Calendar.FRIDAY
            "saturday" -> Calendar.SATURDAY
            else -> -1
        }
    }

    private fun getNextDayOfWeek(targetDay: Int): Long {
        val calendar = Calendar.getInstance()
        val currentDay = calendar.get(Calendar.DAY_OF_WEEK)
        
        val daysToAdd = if (targetDay > currentDay) {
            targetDay - currentDay
        } else {
            7 - currentDay + targetDay
        }
        
        calendar.add(Calendar.DAY_OF_MONTH, daysToAdd)
        calendar.set(Calendar.HOUR_OF_DAY, 9) // Default to 9 AM
        calendar.set(Calendar.MINUTE, 0)
        calendar.set(Calendar.SECOND, 0)
        calendar.set(Calendar.MILLISECOND, 0)
        
        return calendar.timeInMillis
    }
}
```

## Implementation Checklist for Phase 3

### Machine Learning Features
- [ ] Create TaskPredictionModel class
- [ ] Implement StressPredictor
- [ ] Add TensorFlow Lite model files
- [ ] Test prediction accuracy
- [ ] Optimize model performance

### Collaboration Features
- [ ] Create team management models
- [ ] Implement CollaborationService
- [ ] Add cloud sync capabilities
- [ ] Create team UI components
- [ ] Test real-time collaboration

### Document Recognition
- [ ] Implement DocumentScannerService
- [ ] Create SmartDocumentImporter
- [ ] Add ML Kit dependencies
- [ ] Test OCR accuracy
- [ ] Optimize document processing

### Integration Testing
- [ ] Test end-to-end workflows
- [ ] Validate data consistency
- [ ] Performance testing
- [ ] Security testing
- [ ] User acceptance testing

### Deployment Preparation
- [ ] Code review and optimization
- [ ] Documentation updates
- [ ] Error handling improvements
- [ ] Monitoring and analytics setup
- [ ] Release preparation

This completes the comprehensive implementation roadmap for all three phases of AI enhancement for your Daily Planner app.

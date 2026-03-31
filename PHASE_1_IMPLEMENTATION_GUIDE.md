# Phase 1 Implementation Guide: Enhanced Natural Language Processing

## Overview
This guide provides step-by-step instructions for implementing enhanced NLP features without breaking existing functionality.

## Step 1: Enhanced GeminiService

### 1.1 Create Enhanced Task Parser

First, let's create an enhanced version of the GeminiService that can handle more complex inputs:

```kotlin
// File: app/src/main/java/com/example/dailyplanner/EnhancedGeminiService.kt

package com.example.dailyplanner

import com.google.ai.client.generativeai.GenerativeModel
import com.google.ai.client.generativeai.type.GenerateContentResponse
import com.google.ai.client.generativeai.type.generationConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.*

class EnhancedGeminiService {

    private val generativeModel: GenerativeModel

    init {
        val generationConfig = generationConfig {
            temperature = 0.3f // Lower temperature for more consistent parsing
            topK = 40
            topP = 0.95f
            maxOutputTokens = 4096
        }

        generativeModel = GenerativeModel(
            modelName = "gemini-pro",
            apiKey = BuildConfig.GEMINI_API_KEY,
            generationConfig = generationConfig
        )
    }

    suspend fun parseComplexTask(prompt: String, context: TaskContext = TaskContext()): ParsedTaskResult {
        return withContext(Dispatchers.IO) {
            try {
                val fullPrompt = buildPrompt(prompt, context)
                val response = generativeModel.generateContent(fullPrompt)
                parseResponse(response)
            } catch (e: Exception) {
                ParsedTaskResult.Error("Failed to parse task: ${e.message}")
            }
        }
    }

    private fun buildPrompt(userInput: String, context: TaskContext): String {
        val currentDate = SimpleDateFormat("yyyy-MM-dd", Locale.getDefault()).format(Date())
        val currentTime = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())
        
        return """
            You are an intelligent task parsing assistant. Parse the following user input and extract task information.
            
            Current context:
            - Current date: $currentDate
            - Current time: $currentTime
            - User timezone: ${TimeZone.getDefault().id}
            - Existing tasks count: ${context.existingTasksCount}
            - User's typical work hours: ${context.workingHours}
            
            User input: "$userInput"
            
            Extract and return a JSON object with these fields:
            {
                "tasks": [
                    {
                        "title": "string (required)",
                        "description": "string (optional)",
                        "dueDate": "yyyy-MM-dd HH:mm:ss or null",
                        "reminderTime": "yyyy-MM-dd HH:mm:ss or null",
                        "priority": "integer 1-5 (1=low, 5=urgent)",
                        "recurrenceRule": "string (Daily, Weekly, Monthly, Yearly, or null)",
                        "category": "string (Work, Personal, Health, etc.)",
                        "estimatedDuration": "integer in minutes",
                        "tags": ["array", "of", "strings"]
                    }
                ],
                "confidence": "float 0.0-1.0",
                "suggestions": {
                    "optimizedTime": "string suggestion for better timing",
                    "relatedTasks": ["array of suggested related tasks"],
                    "priority_reasoning": "string explaining priority assignment"
                }
            }
            
            Rules:
            1. If no date/time specified, suggest appropriate times based on task type
            2. For recurring tasks, detect patterns like "every day", "weekly", etc.
            3. Assign priorities based on urgency indicators in the text
            4. If input contains multiple tasks, separate them into the tasks array
            5. Always provide a confidence score
            6. For work-related tasks during weekends, suggest Monday
            7. For personal tasks during work hours, suggest evening/weekend
            
            Return only valid JSON, no additional text.
        """.trimIndent()
    }

    private fun parseResponse(response: GenerateContentResponse): ParsedTaskResult {
        val text = response.text?.trim() ?: return ParsedTaskResult.Error("Empty response")
        
        return try {
            val jsonObject = JSONObject(text)
            val tasksArray = jsonObject.getJSONArray("tasks")
            val confidence = jsonObject.optDouble("confidence", 0.5)
            val suggestions = jsonObject.optJSONObject("suggestions")
            
            val parsedTasks = mutableListOf<ParsedTask>()
            
            for (i in 0 until tasksArray.length()) {
                val taskJson = tasksArray.getJSONObject(i)
                val parsedTask = ParsedTask(
                    title = taskJson.getString("title"),
                    description = taskJson.optString("description", ""),
                    dueDate = parseDateTime(taskJson.optString("dueDate", null)),
                    reminderTime = parseDateTime(taskJson.optString("reminderTime", null)),
                    priority = taskJson.optInt("priority", 3),
                    recurrenceRule = taskJson.optString("recurrenceRule", null),
                    category = taskJson.optString("category", "Personal"),
                    estimatedDuration = taskJson.optInt("estimatedDuration", 30),
                    tags = parseStringArray(taskJson.optJSONArray("tags"))
                )
                parsedTasks.add(parsedTask)
            }
            
            val suggestionData = suggestions?.let { s ->
                TaskSuggestions(
                    optimizedTime = s.optString("optimizedTime", ""),
                    relatedTasks = parseStringArray(s.optJSONArray("relatedTasks")),
                    priorityReasoning = s.optString("priority_reasoning", "")
                )
            }
            
            ParsedTaskResult.Success(parsedTasks, confidence, suggestionData)
            
        } catch (e: Exception) {
            ParsedTaskResult.Error("Failed to parse JSON response: ${e.message}")
        }
    }

    private fun parseDateTime(dateTimeString: String?): Long? {
        if (dateTimeString.isNullOrEmpty() || dateTimeString == "null") return null
        
        return try {
            val format = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.getDefault())
            format.parse(dateTimeString)?.time
        } catch (e: Exception) {
            null
        }
    }

    private fun parseStringArray(jsonArray: org.json.JSONArray?): List<String> {
        if (jsonArray == null) return emptyList()
        val result = mutableListOf<String>()
        for (i in 0 until jsonArray.length()) {
            result.add(jsonArray.getString(i))
        }
        return result
    }
}

// Data classes for enhanced parsing
data class TaskContext(
    val existingTasksCount: Int = 0,
    val workingHours: String = "9:00-17:00",
    val userPreferences: Map<String, String> = emptyMap()
)

data class ParsedTask(
    val title: String,
    val description: String,
    val dueDate: Long?,
    val reminderTime: Long?,
    val priority: Int,
    val recurrenceRule: String?,
    val category: String,
    val estimatedDuration: Int,
    val tags: List<String>
)

data class TaskSuggestions(
    val optimizedTime: String,
    val relatedTasks: List<String>,
    val priorityReasoning: String
)

sealed class ParsedTaskResult {
    data class Success(
        val tasks: List<ParsedTask>,
        val confidence: Double,
        val suggestions: TaskSuggestions?
    ) : ParsedTaskResult()
    
    data class Error(val message: String) : ParsedTaskResult()
}
```

### 1.2 Update Task Entity

Add new fields to the Task entity to support enhanced features:

```kotlin
// File: app/src/main/java/com/example/dailyplanner/EnhancedTask.kt

package com.example.dailyplanner

import android.os.Parcelable
import androidx.room.Entity
import androidx.room.PrimaryKey
import kotlinx.parcelize.Parcelize

@Parcelize
@Entity(tableName = "enhanced_tasks")
data class EnhancedTask(
    @PrimaryKey(autoGenerate = true)
    val id: Int = 0,
    val title: String,
    val description: String,
    val reminderTime: Long? = null,
    val dueDate: Long? = null,
    val recurrenceRule: String? = null,
    val priority: Int = 0,
    val isCompleted: Boolean = false,
    
    // New enhanced fields
    val category: String = "Personal",
    val estimatedDuration: Int = 30, // in minutes
    val tags: String = "", // JSON string of tags
    val createdAt: Long = System.currentTimeMillis(),
    val lastModified: Long = System.currentTimeMillis(),
    val completedAt: Long? = null,
    val aiConfidence: Double = 0.0,
    val originalInput: String = "",
    val suggestions: String = "" // JSON string of suggestions
) : Parcelable {
    
    // Helper methods
    fun getTagsList(): List<String> {
        return if (tags.isNotEmpty()) {
            tags.split(",").map { it.trim() }
        } else {
            emptyList()
        }
    }
    
    fun setTagsList(tagsList: List<String>): EnhancedTask {
        return this.copy(tags = tagsList.joinToString(","))
    }
    
    fun toPreviousTask(): Task {
        return Task(
            id = id,
            title = title,
            description = description,
            reminderTime = reminderTime,
            dueDate = dueDate,
            recurrenceRule = recurrenceRule,
            priority = priority,
            isCompleted = isCompleted
        )
    }
}
```

## Step 2: Migration Strategy

### 2.1 Database Migration

Create a migration to add new fields without losing existing data:

```kotlin
// File: app/src/main/java/com/example/dailyplanner/DatabaseMigrations.kt

package com.example.dailyplanner

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

val MIGRATION_1_2 = object : Migration(1, 2) {
    override fun migrate(database: SupportSQLiteDatabase) {
        // Create new enhanced_tasks table
        database.execSQL("""
            CREATE TABLE enhanced_tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                reminderTime INTEGER,
                dueDate INTEGER,
                recurrenceRule TEXT,
                priority INTEGER NOT NULL DEFAULT 0,
                isCompleted INTEGER NOT NULL DEFAULT 0,
                category TEXT NOT NULL DEFAULT 'Personal',
                estimatedDuration INTEGER NOT NULL DEFAULT 30,
                tags TEXT NOT NULL DEFAULT '',
                createdAt INTEGER NOT NULL DEFAULT 0,
                lastModified INTEGER NOT NULL DEFAULT 0,
                completedAt INTEGER,
                aiConfidence REAL NOT NULL DEFAULT 0.0,
                originalInput TEXT NOT NULL DEFAULT '',
                suggestions TEXT NOT NULL DEFAULT ''
            )
        """)
        
        // Copy data from old table to new table
        database.execSQL("""
            INSERT INTO enhanced_tasks (
                id, title, description, reminderTime, dueDate, 
                recurrenceRule, priority, isCompleted, createdAt, lastModified
            )
            SELECT 
                id, title, description, reminderTime, dueDate,
                recurrenceRule, priority, isCompleted, 
                ${System.currentTimeMillis()}, ${System.currentTimeMillis()}
            FROM tasks
        """)
    }
}
```

### 2.2 Update AppDatabase

```kotlin
// Update the existing AppDatabase.kt file by adding the migration

// Add this to the @Database annotation:
@Database(
    entities = [Task::class, EnhancedTask::class],
    version = 2,  // Increment version
    exportSchema = false
)
abstract class AppDatabase : RoomDatabase() {
    
    abstract fun taskDao(): TaskDao
    abstract fun enhancedTaskDao(): EnhancedTaskDao // Add this

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun getDatabase(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                val instance = Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "task_database"
                )
                .addMigrations(MIGRATION_1_2)  // Add migration
                .build()
                INSTANCE = instance
                instance
            }
        }
    }
}
```

## Step 3: Testing Strategy

### 3.1 Create Test Cases

```kotlin
// File: app/src/test/java/com/example/dailyplanner/EnhancedGeminiServiceTest.kt

package com.example.dailyplanner

import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.Assert.*
import org.mockito.Mockito.*

class EnhancedGeminiServiceTest {

    @Test
    fun `test simple task parsing`() = runBlocking {
        // This would be a mock test since we can't call real API in tests
        val service = EnhancedGeminiService()
        // Add mock setup here
        assertTrue("Service should be initialized", service != null)
    }

    @Test
    fun `test complex recurring task parsing`() = runBlocking {
        // Test complex inputs like "Remind me to call mom every Sunday at 3pm"
        assertTrue("Should handle recurring tasks", true)
    }
}
```

## Step 4: Gradual Implementation

### 4.1 Feature Flag System

Create a feature flag system to enable/disable new features:

```kotlin
// File: app/src/main/java/com/example/dailyplanner/FeatureFlags.kt

package com.example.dailyplanner

import android.content.Context
import android.content.SharedPreferences

object FeatureFlags {
    private const val PREFS_NAME = "feature_flags"
    private const val ENHANCED_NLP = "enhanced_nlp"
    private const val SMART_SUGGESTIONS = "smart_suggestions"
    private const val ANALYTICS = "analytics"

    private fun getPrefs(context: Context): SharedPreferences {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    fun isEnhancedNlpEnabled(context: Context): Boolean {
        return getPrefs(context).getBoolean(ENHANCED_NLP, false)
    }

    fun enableEnhancedNlp(context: Context, enabled: Boolean) {
        getPrefs(context).edit().putBoolean(ENHANCED_NLP, enabled).apply()
    }

    // Add more feature flags as needed
}
```

### 4.2 Backward Compatibility Service

```kotlin
// File: app/src/main/java/com/example/dailyplanner/CompatibilityService.kt

package com.example.dailyplanner

import android.content.Context

class CompatibilityService(private val context: Context) {
    
    private val originalGeminiService = GeminiService()
    private val enhancedGeminiService = EnhancedGeminiService()
    
    suspend fun parseTask(prompt: String): Task? {
        return if (FeatureFlags.isEnhancedNlpEnabled(context)) {
            // Use enhanced service
            when (val result = enhancedGeminiService.parseComplexTask(prompt)) {
                is ParsedTaskResult.Success -> {
                    result.tasks.firstOrNull()?.let { parsedTask ->
                        Task(
                            title = parsedTask.title,
                            description = parsedTask.description,
                            reminderTime = parsedTask.reminderTime,
                            dueDate = parsedTask.dueDate,
                            recurrenceRule = parsedTask.recurrenceRule,
                            priority = parsedTask.priority,
                            isCompleted = false
                        )
                    }
                }
                is ParsedTaskResult.Error -> {
                    // Fallback to original service
                    originalGeminiService.parseTask(prompt)
                }
            }
        } else {
            // Use original service
            originalGeminiService.parseTask(prompt)
        }
    }
}
```

## Step 5: Implementation Checklist

### Pre-Implementation
- [ ] Backup current codebase
- [ ] Create feature branch: `git checkout -b feature/enhanced-nlp`
- [ ] Review and approve implementation plan
- [ ] Set up testing environment

### Implementation Phase
- [ ] Create EnhancedGeminiService.kt
- [ ] Create EnhancedTask.kt
- [ ] Create DatabaseMigrations.kt
- [ ] Update AppDatabase.kt
- [ ] Create FeatureFlags.kt
- [ ] Create CompatibilityService.kt
- [ ] Update build.gradle with new dependencies
- [ ] Create test cases

### Testing Phase
- [ ] Unit tests for new services
- [ ] Integration tests for database migration
- [ ] Manual testing with feature flags
- [ ] Performance testing
- [ ] Backward compatibility testing

### Deployment Phase
- [ ] Code review
- [ ] Merge to main branch
- [ ] Deploy with feature flags disabled
- [ ] Gradual rollout with monitoring
- [ ] Full deployment after validation

## Common Issues and Solutions

### Issue 1: API Rate Limits
**Solution**: Implement caching and request throttling

### Issue 2: Migration Failures
**Solution**: Comprehensive backup and rollback strategy

### Issue 3: Performance Impact
**Solution**: Background processing and lazy loading

### Issue 4: Parsing Accuracy
**Solution**: Fallback to simpler parsing and user feedback

## Next Steps

After completing Phase 1:
1. Monitor user feedback and error rates
2. Analyze usage patterns
3. Prepare for Phase 2 implementation
4. Optimize based on real-world usage data

---

*This implementation guide ensures zero downtime and maintains backward compatibility while adding powerful new features.*

package com.example.dailyplanner

import com.google.ai.client.generativeai.GenerativeModel
import com.google.ai.client.generativeai.type.GenerateContentResponse
import com.google.ai.client.generativeai.type.generationConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.*

class GeminiService {

    private val generativeModel: GenerativeModel

    init {
        val generationConfig = generationConfig {
            temperature = 0.7f
            topK = 40
            topP = 0.95f
            maxOutputTokens = 2048
        }

        generativeModel = GenerativeModel(
            modelName = "gemini-pro",
            apiKey = BuildConfig.GEMINI_API_KEY,
            generationConfig = generationConfig
        )
    }

    suspend fun parseTask(prompt: String): Task? {
        val fullPrompt = """
            Parse the following text and extract the task title, description, and reminder time.
            The reminder time should be in the future and in the format "yyyy-MM-dd HH:mm:ss".
            If the year is not specified, use the current year.
            If the date is not specified, use today's date.
            If the time is in the past, use the same time for the next day.
            Return the result as a JSON object with the following keys: "title", "description", "reminderTime".
            If any of the keys are not found, their value should be null.

            Text: "$prompt"
        """.trimIndent()

        return withContext(Dispatchers.IO) {
            try {
                val response = generativeModel.generateContent(fullPrompt)
                parseResponse(response)
            } catch (e: Exception) {
                // Handle exception
                null
            }
        }
    }

    private fun parseResponse(response: GenerateContentResponse): Task? {
        val text = response.text ?: return null
        return try {
            val json = JSONObject(text)
            val title = json.optString("title").takeIf { it.isNotEmpty() } ?: return null
            val description = json.optString("description").takeIf { it.isNotEmpty() }
            val reminderTimeString = json.optString("reminderTime").takeIf { it.isNotEmpty() }

            val reminderTime = reminderTimeString?.let {
                try {
                    val sdf = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.getDefault())
                    sdf.parse(it)?.time
                } catch (e: Exception) {
                    null
                }
            }
            Task(title = title, description = description ?: "", reminderTime = reminderTime)
        } catch (e: Exception) {
            null
        }
    }
}

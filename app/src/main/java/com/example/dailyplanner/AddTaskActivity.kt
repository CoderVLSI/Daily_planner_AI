package com.example.dailyplanner

import android.Manifest
import android.app.Activity
import android.app.TimePickerDialog
import android.content.Intent
import android.content.pm.PackageManager
import androidx.appcompat.app.AppCompatActivity
import android.os.Bundle
import android.speech.RecognizerIntent
import android.view.View
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.ImageButton
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.*
// import com.example.dailyplanner.ai.*
// import com.example.dailyplanner.analytics.*

class AddTaskActivity : AppCompatActivity() {

    private lateinit var taskDao: TaskDao
    // private lateinit var enhancedTaskDao: EnhancedTaskDao
    // private lateinit var taskManager: TaskManager
    // private lateinit var featureFlags: FeatureFlags
    private lateinit var titleEditText: EditText
    private lateinit var descriptionEditText: EditText
    private lateinit var micButton: ImageButton
    private lateinit var timePickerButton: Button
    private lateinit var selectedTimeText: TextView
    private lateinit var smartAddButton: Button
    private lateinit var recurrenceSpinner: Spinner

    private var existingTask: Task? = null
    private val calendar: Calendar = Calendar.getInstance()
    // reminderTime stores the selected due date/time as Long (timestamp)
    private var reminderTime: Long? = null 
    private var recurrenceRuleFromSpinner: String? = null

    private val geminiService = GeminiService()

    private val REQUEST_CODE_SPEECH_INPUT = 1
    private val REQUEST_CODE_RECORD_AUDIO_PERMISSION = 200

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_add_task)

        val database = AppDatabase.getDatabase(this)
        taskDao = database.taskDao()
        // enhancedTaskDao = database.enhancedTaskDao()
        
        // TODO: Initialize task manager with AI services when packages are organized
        // val analyticsService = AnalyticsService(database.analyticsDao(), enhancedTaskDao, this)
        // val enhancedGeminiService = EnhancedGeminiService()
        // taskManager = TaskManager(this, taskDao, enhancedTaskDao, analyticsService, enhancedGeminiService)

        titleEditText = findViewById(R.id.addTaskTitle)
        descriptionEditText = findViewById(R.id.addTaskDescription)
        micButton = findViewById(R.id.micButton)
        timePickerButton = findViewById(R.id.timePickerButton)
        selectedTimeText = findViewById(R.id.selectedTimeText)
        smartAddButton = findViewById(R.id.smartAddButton)
        recurrenceSpinner = findViewById(R.id.recurrenceSpinner)

        setupRecurrenceSpinner()

        existingTask = intent.getParcelableExtra("task")
        existingTask?.let {
            titleEditText.setText(it.title)
            descriptionEditText.setText(it.description)
            // Use dueDate from Task
            it.dueDate?.let { time -> 
                reminderTime = time
                calendar.timeInMillis = time
                updateSelectedTimeText()
            }
            it.recurrenceRule?.let { rule ->
                val recurrenceOptions = resources.getStringArray(R.array.recurrence_options)
                val position = recurrenceOptions.indexOf(rule)
                if (position >= 0) {
                    recurrenceSpinner.setSelection(position)
                }
            }
        }

        micButton.setOnClickListener {
            checkPermissionAndStartSpeechToText()
        }

        timePickerButton.setOnClickListener {
            showTimePickerDialog()
        }

        smartAddButton.setOnClickListener {
            smartAddTask()
        }

        val saveButton = findViewById<Button>(R.id.saveTaskButton)
        saveButton.setOnClickListener {
            saveTask()
        }
    }

    private fun setupRecurrenceSpinner() {
        val recurrenceOptions = resources.getStringArray(R.array.recurrence_options)
        val adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, recurrenceOptions)
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        recurrenceSpinner.adapter = adapter

        recurrenceSpinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>, view: View?, position: Int, id: Long) {
                val selected = parent.getItemAtPosition(position).toString()
                recurrenceRuleFromSpinner = if (selected == "Does not repeat") null else selected
            }

            override fun onNothingSelected(parent: AdapterView<*>) {
                recurrenceRuleFromSpinner = null
            }
        }
    }

    private fun smartAddTask() {
        // TODO: Implement AI task parsing when packages are organized
        Toast.makeText(this, "Smart Add coming soon! AI features being set up.", Toast.LENGTH_SHORT).show()
        /*
        val prompt = titleEditText.text.toString()
        if (prompt.isNotEmpty()) {
            lifecycleScope.launch {
                when (val result = taskManager.createTaskFromInput(prompt)) {
                    is CreateTaskResult.Success -> {
                        if (result.tasks.isNotEmpty()) {
                            val task = result.tasks.first()
                            titleEditText.setText(task.title)
                            descriptionEditText.setText(task.description)
                            
                            task.dueDate?.let { dueDate ->
                                reminderTime = dueDate
                                calendar.timeInMillis = dueDate
                                updateSelectedTimeText()
                            }
                            
                            task.recurrenceRule?.let { rule ->
                                val recurrenceOptions = resources.getStringArray(R.array.recurrence_options)
                                val position = recurrenceOptions.indexOf(rule)
                                if (position >= 0) {
                                    recurrenceSpinner.setSelection(position)
                                }
                            }
                            
                            Toast.makeText(this@AddTaskActivity, 
                                "AI parsed your task! Review and save.", 
                                Toast.LENGTH_SHORT).show()
                        }
                    }
                    is CreateTaskResult.Error -> {
                        Toast.makeText(this@AddTaskActivity, 
                            "AI parsing failed: ${result.message}", 
                            Toast.LENGTH_SHORT).show()
                    }
                }
            }
        }
        */
    }

    private fun showTimePickerDialog() {
        val timeSetListener = TimePickerDialog.OnTimeSetListener { _, hourOfDay, minute ->
            val currentCalendar = Calendar.getInstance() // Keep current date
            currentCalendar.set(Calendar.HOUR_OF_DAY, hourOfDay)
            currentCalendar.set(Calendar.MINUTE, minute)
            currentCalendar.set(Calendar.SECOND, 0)
            currentCalendar.set(Calendar.MILLISECOND, 0)
            
            // Ensure the selected time is in the future for today, or set for today anyway
            // If you want to force it to be tomorrow if time is past, add that logic here.
            // For now, it just sets the time for the current date.

            reminderTime = currentCalendar.timeInMillis
            calendar.timeInMillis = reminderTime!! // update activity calendar for display
            updateSelectedTimeText()
        }
        TimePickerDialog(this, timeSetListener, calendar.get(Calendar.HOUR_OF_DAY), calendar.get(Calendar.MINUTE), true).show()
    }

    private fun updateSelectedTimeText() {
        reminderTime?.let {
            val sdf = SimpleDateFormat("EEE, MMM d, hh:mm a", Locale.getDefault()) // More descriptive format
            selectedTimeText.text = "Due: ${sdf.format(it)}"
            selectedTimeText.visibility = View.VISIBLE
        } ?: run {
            selectedTimeText.text = "No due date set"
            // selectedTimeText.visibility = View.GONE // Or keep it visible with "No due date set"
        }
    }

    private fun checkPermissionAndStartSpeechToText() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            startSpeechToText()
        } else {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_CODE_RECORD_AUDIO_PERMISSION)
        }
    }

    private fun startSpeechToText() {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault())
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak to text")
        try {
            startActivityForResult(intent, REQUEST_CODE_SPEECH_INPUT)
        } catch (e: Exception) {
            Toast.makeText(this, "Speech recognition not available", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_CODE_RECORD_AUDIO_PERMISSION) {
            if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                startSpeechToText()
            } else {
                Toast.makeText(this, "Permission denied", Toast.LENGTH_SHORT).show()
            }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_CODE_SPEECH_INPUT) {
            if (resultCode == Activity.RESULT_OK && data != null) {
                val result = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                titleEditText.setText(result?.get(0))
                // smartAddTask() // Maybe not call smart add here, let user confirm first
            }
        }
    }

    private fun saveTask() {
        val title = titleEditText.text.toString().trim()
        val description = descriptionEditText.text.toString().trim()

        if (title.isEmpty()) {
            Toast.makeText(this, "Title cannot be empty", Toast.LENGTH_SHORT).show()
            return
        }

        // Create enhanced task using TaskManager if AI features are enabled
        lifecycleScope.launch {
            if (existingTask != null) {
                val updatedTask = existingTask!!.copy(
                    title = title,
                    description = description,
                    dueDate = reminderTime,
                    recurrenceRule = recurrenceRuleFromSpinner,
                    priority = existingTask!!.priority, 
                    isCompleted = existingTask!!.isCompleted
                )
                
                taskDao.updateTask(updatedTask)
                NotificationScheduler.scheduleNotification(this@AddTaskActivity, updatedTask)
                finish()
            } else {
                // For new tasks, use regular task creation for now
                // TODO: Enable AI enhancement when packages are organized
                /*
                if (featureFlags.isAiEnhancementsEnabled()) {
                    val fullPrompt = "$title${if (description.isNotBlank()) " - $description" else ""}"
                    when (val result = taskManager.createTaskFromInput(fullPrompt)) {
                        is CreateTaskResult.Success -> {
                            if (result.tasks.isNotEmpty()) {
                                val enhancedTask = result.tasks.first()
                                val finalTask = enhancedTask.toPreviousTask().copy(
                                    dueDate = reminderTime,
                                    recurrenceRule = recurrenceRuleFromSpinner
                                )
                                
                                val newId = taskDao.insertTask(finalTask)
                                if (newId > 0) {
                                    val finalTaskToSchedule = finalTask.copy(id = newId.toInt())
                                    NotificationScheduler.scheduleNotification(this@AddTaskActivity, finalTaskToSchedule)
                                }
                                finish()
                            }
                        }
                        is CreateTaskResult.Error -> {
                            // Fall back to regular task creation
                            saveRegularTask(title, description)
                        }
                    }
                } else {
                */
                    saveRegularTask(title, description)
                // }
            }
        }
    }
    
    private suspend fun saveRegularTask(title: String, description: String) {
        val taskToSave = Task(
            title = title,
            description = description,
            dueDate = reminderTime,
            recurrenceRule = recurrenceRuleFromSpinner
        )
        
        val newId = taskDao.insertTask(taskToSave)
        if (newId > 0) {
            val finalTaskToSchedule = taskToSave.copy(id = newId.toInt())
            NotificationScheduler.scheduleNotification(this@AddTaskActivity, finalTaskToSchedule)
        }
        finish()
    }
}

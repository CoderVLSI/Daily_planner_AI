package com.example.dailyplanner

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import java.util.*

class NotificationReceiver : BroadcastReceiver() {

    companion object {
        const val EXTRA_TASK_ID = "taskId"
        const val EXTRA_TASK_TITLE = "taskTitle"
        const val EXTRA_TASK_DESCRIPTION = "taskDescription"
        const val EXTRA_RECURRENCE_RULE = "recurrenceRule"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val taskId = intent.getIntExtra(EXTRA_TASK_ID, 0) // Default to 0, but a valid ID should always be passed
        val taskTitle = intent.getStringExtra(EXTRA_TASK_TITLE)
        val taskDescription = intent.getStringExtra(EXTRA_TASK_DESCRIPTION)
        val recurrenceRule = intent.getStringExtra(EXTRA_RECURRENCE_RULE)

        // Intent to launch MainActivity when notification is tapped
        val mainActivityIntent = Intent(context, MainActivity::class.java).apply {
            putExtra(EXTRA_TASK_ID, taskId) // Optional: pass taskId to MainActivity
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        }
        val tapPendingIntent: PendingIntent = PendingIntent.getActivity(
            context,
            taskId, // Use taskId for a unique request code for the tap PendingIntent
            mainActivityIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, "task_reminder_channel")
            .setSmallIcon(R.drawable.ic_launcher_foreground) // Using app's foreground launcher icon
            .setContentTitle(taskTitle ?: "Task Reminder")
            .setContentText(taskDescription ?: "Your task is due.")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(tapPendingIntent)
            .setAutoCancel(true) // Notification dismissed when tapped
            .build()

        val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        // Use taskId as a unique ID for the notification
        // If taskId could be 0 for some reason (e.g. error in passing), ensure a fallback or handle it
        notificationManager.notify(if (taskId == 0) Random().nextInt() else taskId, notification)


        if (recurrenceRule != null && taskId != 0) { // Also ensure taskId is valid for rescheduling
            rescheduleNotification(context, taskId, taskTitle, taskDescription, recurrenceRule)
        }
    }

    private fun rescheduleNotification(
        context: Context,
        taskId: Int,
        taskTitle: String?,
        taskDescription: String?,
        recurrenceRule: String
    ) {
        val calendar = Calendar.getInstance()
        // It's important that calendar is set to the *next* due time correctly.
        // The current logic just adds to the current time. This should ideally be based on the original task's due time.
        // For simplicity, we'll keep the existing logic of adding to current time for now,
        // but this is a key area for improvement for accurate recurrence.
        when (recurrenceRule) {
            "Daily" -> calendar.add(Calendar.DAY_OF_YEAR, 1)
            "Weekly" -> calendar.add(Calendar.WEEK_OF_YEAR, 1)
            "Monthly" -> calendar.add(Calendar.MONTH, 1)
            // Add other recurrence rules if any
        }

        val intent = Intent(context, NotificationReceiver::class.java).apply {
            putExtra(EXTRA_TASK_ID, taskId)
            putExtra(EXTRA_TASK_TITLE, taskTitle)
            putExtra(EXTRA_TASK_DESCRIPTION, taskDescription)
            putExtra(EXTRA_RECURRENCE_RULE, recurrenceRule)
        }
        // Use taskId for a unique request code for the broadcast PendingIntent
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            taskId, // Using taskId to make the PendingIntent unique for this task's recurrence
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        // Ensure you have SCHEDULE_EXACT_ALARM permission for this to work reliably on newer APIs
        alarmManager.setExact(AlarmManager.RTC_WAKEUP, calendar.timeInMillis, pendingIntent)
    }
}

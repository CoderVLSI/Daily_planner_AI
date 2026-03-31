package com.example.dailyplanner

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import java.util.*

object NotificationScheduler {

    fun scheduleNotification(context: Context, task: Task) {
        if (task.dueDate == null || task.dueDate!! < System.currentTimeMillis()) {
            // Do not schedule for past dates or if due date is not set
            // Optionally, cancel any existing notification for this task if it was previously scheduled
            cancelNotification(context, task.id)
            Log.d("NotificationScheduler", "Task ${task.id} due date is in the past or null. Notification not scheduled.")
            return
        }

        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

        val intent = Intent(context, NotificationReceiver::class.java).apply {
            putExtra(NotificationReceiver.EXTRA_TASK_ID, task.id)
            putExtra(NotificationReceiver.EXTRA_TASK_TITLE, task.title)
            putExtra(NotificationReceiver.EXTRA_TASK_DESCRIPTION, task.description ?: "Your task is approaching!") // Fallback description
            if (!task.recurrenceRule.isNullOrEmpty() && task.recurrenceRule != "Does not repeat") {
                putExtra(NotificationReceiver.EXTRA_RECURRENCE_RULE, task.recurrenceRule)
            }
        }

        // Use taskId for a unique request code for the PendingIntent
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            task.id,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // Ensure we have permission for exact alarms if targeting Android S+
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (alarmManager.canScheduleExactAlarms()) {
                alarmManager.setExact(AlarmManager.RTC_WAKEUP, task.dueDate!!, pendingIntent)
                Log.d("NotificationScheduler", "Scheduled exact notification for task ${task.id} at ${Date(task.dueDate!!)}")
            } else {
                // Fallback or request permission. For now, just log.
                // Consider using setWindow or a less precise alarm if exact permission is not granted.
                alarmManager.set(AlarmManager.RTC_WAKEUP, task.dueDate!!, pendingIntent) // Less precise fallback
                Log.w("NotificationScheduler", "Cannot schedule exact alarms. Scheduled a less precise notification for task ${task.id}.")
            }
        } else {
            alarmManager.setExact(AlarmManager.RTC_WAKEUP, task.dueDate!!, pendingIntent)
            Log.d("NotificationScheduler", "Scheduled exact notification for task ${task.id} at ${Date(task.dueDate!!)}")
        }
    }

    fun cancelNotification(context: Context, taskId: Int) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, NotificationReceiver::class.java)
        // The PendingIntent must match the one used for scheduling (action, extras might not be needed for matching but request code is key)
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            taskId,
            intent,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE // FLAG_NO_CREATE to check if it exists
        )

        if (pendingIntent != null) {
            alarmManager.cancel(pendingIntent)
            pendingIntent.cancel() // Also cancel the PendingIntent itself
            Log.d("NotificationScheduler", "Cancelled notification for task $taskId")
        } else {
            Log.d("NotificationScheduler", "No notification found to cancel for task $taskId (PendingIntent was null)")
        }
    }
}

package com.example.dailyplanner

import android.os.Parcelable
import androidx.room.Entity
import androidx.room.PrimaryKey
import kotlinx.parcelize.Parcelize

@Parcelize
@Entity(tableName = "tasks")
data class Task(
    @PrimaryKey(autoGenerate = true)
    val id: Int = 0,
    val title: String,
    val description: String,
    val reminderTime: Long? = null,
    val dueDate: Long? = null,
    val recurrenceRule: String? = null,
    val priority: Int = 0,
    val isCompleted: Boolean = false
) : Parcelable

package com.example.dailyplanner

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface TaskDao {

    @Query("SELECT * FROM tasks ORDER BY id DESC")
    fun getAllTasks(): Flow<List<Task>>

    // Modified to return Long (the new rowId)
    @Insert(onConflict = OnConflictStrategy.REPLACE) // Added onConflict strategy as a good practice
    suspend fun insertTask(task: Task): Long

    @Update
    suspend fun updateTask(task: Task): Int // Typically returns Int (number of rows updated)

    @Delete
    suspend fun deleteTask(task: Task): Int // Typically returns Int (number of rows deleted)

    // It seems you were missing a way to get a single task by ID, which can be useful.
    @Query("SELECT * FROM tasks WHERE id = :taskId")
    suspend fun getTaskById(taskId: Int): Task?
}

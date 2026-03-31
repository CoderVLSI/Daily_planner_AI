package com.example.dailyplanner

import android.app.AlertDialog
import android.content.Intent
import android.os.Bundle
import androidx.fragment.app.Fragment
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import kotlinx.coroutines.launch

class TodayFragment : Fragment() {

    private lateinit var taskDao: TaskDao
    private lateinit var taskAdapter: TaskAdapter

    override fun onCreateView(
        inflater: LayoutInflater, container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View? {
        val view = inflater.inflate(R.layout.fragment_today, container, false)

        taskDao = AppDatabase.getDatabase(requireContext()).taskDao()
        taskAdapter = TaskAdapter(
            onEditClick = { task ->
                val intent = Intent(requireContext(), AddTaskActivity::class.java)
                intent.putExtra("task", task)
                startActivity(intent)
            },
            onDeleteClick = { task ->
                showDeleteConfirmationDialog(task)
            }
        )

        val recyclerView = view.findViewById<RecyclerView>(R.id.tasksRecyclerView)
        recyclerView.adapter = taskAdapter
        recyclerView.layoutManager = LinearLayoutManager(requireContext())

        lifecycleScope.launch {
            taskDao.getAllTasks().collect { tasks ->
                taskAdapter.submitList(tasks)
            }
        }

        return view
    }

    private fun showDeleteConfirmationDialog(task: Task) {
        AlertDialog.Builder(requireContext())
            .setTitle("Delete Task")
            .setMessage("Are you sure you want to delete this task?")
            .setPositiveButton("Delete") { _, _ ->
                deleteTask(task)
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun deleteTask(task: Task) {
        lifecycleScope.launch {
            taskDao.deleteTask(task)
        }
    }
}

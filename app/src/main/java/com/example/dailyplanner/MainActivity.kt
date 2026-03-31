package com.example.dailyplanner

import android.content.Intent
import androidx.appcompat.app.AppCompatActivity
import android.os.Bundle
import android.widget.TextView
import androidx.fragment.app.Fragment
import com.google.android.material.bottomnavigation.BottomNavigationView
import com.google.android.material.floatingactionbutton.FloatingActionButton

class MainActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        
        try {
            setContentView(R.layout.activity_main)
            
            // Test database initialization
            val database = AppDatabase.getDatabase(this)
            
            val bottomNavigation = findViewById<BottomNavigationView>(R.id.bottom_navigation)
            bottomNavigation.setOnItemSelectedListener { item ->
                var selectedFragment: Fragment? = null
                when (item.itemId) {
                    R.id.nav_today -> selectedFragment = TodayFragment()
                    R.id.nav_upcoming -> selectedFragment = UpcomingFragment()
                    R.id.nav_settings -> selectedFragment = SettingsFragment()
                }
                if (selectedFragment != null) {
                    supportFragmentManager.beginTransaction().replace(R.id.fragment_container, selectedFragment).commit()
                }
                true
            }

            // Load the default fragment
            if (savedInstanceState == null) {
                bottomNavigation.selectedItemId = R.id.nav_today
            }

            val fab = findViewById<FloatingActionButton>(R.id.addTaskFab)
            fab.setOnClickListener {
                val intent = Intent(this, AddTaskActivity::class.java)
                startActivity(intent)
            }
            
            // TODO: Enable AI features when packages are organized
            /*
            val aiButton = findViewById<FloatingActionButton>(R.id.aiFeaturesButton)
            aiButton.setOnClickListener {
                val intent = Intent(this, AIFeaturesActivity::class.java)
                startActivity(intent)
            }
            */
        } catch (e: Exception) {
            e.printStackTrace()
            // Show error message instead of crashing
            setContentView(android.R.layout.simple_list_item_1)
            findViewById<TextView>(android.R.id.text1).text = "Error: ${e.message}"
        }
    }
}

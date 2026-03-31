package com.example.dailyplanner

import android.content.Context
import android.os.Bundle
import androidx.fragment.app.Fragment
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.RadioButton
import android.widget.RadioGroup
import androidx.appcompat.app.AppCompatDelegate

class SettingsFragment : Fragment() {

    override fun onCreateView(
        inflater: LayoutInflater, container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View? {
        val view = inflater.inflate(R.layout.fragment_settings, container, false)

        val radioGroup = view.findViewById<RadioGroup>(R.id.theme_radio_group)
        val sharedPreferences = requireActivity().getSharedPreferences("theme_prefs", Context.MODE_PRIVATE)
        val currentNightMode = sharedPreferences.getInt("night_mode", AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM)

        when (currentNightMode) {
            AppCompatDelegate.MODE_NIGHT_NO -> view.findViewById<RadioButton>(R.id.light_theme_radio_button).isChecked = true
            AppCompatDelegate.MODE_NIGHT_YES -> view.findViewById<RadioButton>(R.id.dark_theme_radio_button).isChecked = true
            else -> view.findViewById<RadioButton>(R.id.system_default_theme_radio_button).isChecked = true
        }

        radioGroup.setOnCheckedChangeListener { _, checkedId ->
            val mode = when (checkedId) {
                R.id.light_theme_radio_button -> AppCompatDelegate.MODE_NIGHT_NO
                R.id.dark_theme_radio_button -> AppCompatDelegate.MODE_NIGHT_YES
                else -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
            }
            AppCompatDelegate.setDefaultNightMode(mode)
            sharedPreferences.edit().putInt("night_mode", mode).apply()
        }

        return view
    }
}

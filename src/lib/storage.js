import AsyncStorage from "@react-native-async-storage/async-storage";

const TASKS_KEY = "daily-planner/tasks";
const SETTINGS_KEY = "daily-planner/settings";

export async function loadTasks() {
  try {
    const raw = await AsyncStorage.getItem(TASKS_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

export async function saveTasks(tasks) {
  try {
    await AsyncStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
  } catch (error) {
    // Ignore persistence failures to keep the UI responsive.
  }
}

export async function loadSettings() {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return {
        themePreference: "system",
        aiMode: "auto",
      };
    }

    const parsed = JSON.parse(raw);
    return {
      themePreference: parsed.themePreference ?? "system",
      aiMode: parsed.aiMode ?? "auto",
    };
  } catch (error) {
    return {
      themePreference: "system",
      aiMode: "auto",
    };
  }
}

export async function saveSettings(settings) {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    // Ignore persistence failures to keep the UI responsive.
  }
}

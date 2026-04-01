import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const GEMINI_API_KEY_STORAGE_KEY = "daily-planner/ai/gemini-api-key";
const GEMINI_MODEL_STORAGE_KEY = "daily-planner/ai/gemini-model";

export const DEFAULT_GEMINI_MODEL =
  process.env.EXPO_PUBLIC_GEMINI_MODEL || "gemini-2.0-flash-001";

export async function loadAiPreferences() {
  try {
    const [geminiApiKey, storedModel] = await Promise.all([
      loadStoredApiKey(),
      AsyncStorage.getItem(GEMINI_MODEL_STORAGE_KEY),
    ]);

    return {
      geminiApiKey,
      geminiModel: storedModel || DEFAULT_GEMINI_MODEL,
    };
  } catch (error) {
    return {
      geminiApiKey: "",
      geminiModel: DEFAULT_GEMINI_MODEL,
    };
  }
}

export async function saveAiPreferences({ geminiApiKey, geminiModel }) {
  const normalizedApiKey = String(geminiApiKey || "").trim();
  const normalizedModel = String(geminiModel || "").trim() || DEFAULT_GEMINI_MODEL;

  await Promise.all([
    persistApiKey(normalizedApiKey),
    AsyncStorage.setItem(GEMINI_MODEL_STORAGE_KEY, normalizedModel),
  ]);

  return {
    geminiApiKey: normalizedApiKey,
    geminiModel: normalizedModel,
  };
}

export async function clearAiPreferences() {
  await Promise.all([
    persistApiKey(""),
    AsyncStorage.removeItem(GEMINI_MODEL_STORAGE_KEY),
  ]);

  return {
    geminiApiKey: "",
    geminiModel: DEFAULT_GEMINI_MODEL,
  };
}

export async function getGeminiRuntimeConfig() {
  try {
    const [storedApiKey, storedModel] = await Promise.all([
      loadStoredApiKey(),
      AsyncStorage.getItem(GEMINI_MODEL_STORAGE_KEY),
    ]);

    const envApiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY || "";
    const apiKey = storedApiKey || envApiKey;

    return {
      apiKey,
      model: storedModel || DEFAULT_GEMINI_MODEL,
      source: storedApiKey ? "settings" : envApiKey ? "env" : "none",
    };
  } catch (error) {
    return {
      apiKey: process.env.EXPO_PUBLIC_GEMINI_API_KEY || "",
      model: DEFAULT_GEMINI_MODEL,
      source: process.env.EXPO_PUBLIC_GEMINI_API_KEY ? "env" : "none",
    };
  }
}

export function getAiStorageCopy() {
  return Platform.OS === "web"
    ? "Stored locally in this browser."
    : "Stored securely on this device.";
}

async function loadStoredApiKey() {
  try {
    if (Platform.OS === "web") {
      return (await AsyncStorage.getItem(GEMINI_API_KEY_STORAGE_KEY)) || "";
    }

    return (await SecureStore.getItemAsync(GEMINI_API_KEY_STORAGE_KEY)) || "";
  } catch (error) {
    return "";
  }
}

async function persistApiKey(apiKey) {
  if (Platform.OS === "web") {
    if (apiKey) {
      await AsyncStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, apiKey);
      return;
    }

    await AsyncStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    return;
  }

  if (apiKey) {
    await SecureStore.setItemAsync(GEMINI_API_KEY_STORAGE_KEY, apiKey);
    return;
  }

  await SecureStore.deleteItemAsync(GEMINI_API_KEY_STORAGE_KEY);
}

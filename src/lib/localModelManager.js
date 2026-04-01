import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";

const MODEL_STATE_KEY = "daily-planner/local-model/state";
const MODEL_DIR = `${FileSystem.documentDirectory || ""}local-models`;

export const LOCAL_MODEL_PRESETS = [
  {
    id: "gemma-3-270m-q8",
    label: "Gemma 3 270M",
    provider: "ggml-org / Hugging Face",
    sizeLabel: "292 MB",
    filename: "gemma-3-270m-Q8_0.gguf",
    url:
      "https://huggingface.co/ggml-org/gemma-3-270m-GGUF/resolve/main/gemma-3-270m-Q8_0.gguf?download=true",
  },
  {
    id: "functiongemma-270m-q8",
    label: "FunctionGemma 270M",
    provider: "ggml-org / Hugging Face",
    sizeLabel: "292 MB",
    filename: "functiongemma-270m-it-Q8_0.gguf",
    url:
      "https://huggingface.co/ggml-org/functiongemma-270m-it-GGUF/resolve/main/functiongemma-270m-it-Q8_0.gguf?download=true",
  },
];

export async function loadLocalModelState() {
  try {
    const raw = await AsyncStorage.getItem(MODEL_STATE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      selectedPresetId: parsed.selectedPresetId || LOCAL_MODEL_PRESETS[0].id,
      downloadedModel: parsed.downloadedModel || null,
      downloadStatus: "idle",
      progress: 0,
      error: null,
    };
  } catch (error) {
    return {
      selectedPresetId: LOCAL_MODEL_PRESETS[0].id,
      downloadedModel: null,
      downloadStatus: "idle",
      progress: 0,
      error: null,
    };
  }
}

export async function saveSelectedLocalModelPreset(selectedPresetId) {
  const current = await loadLocalModelState();
  const next = {
    ...current,
    selectedPresetId,
    downloadStatus: "idle",
    progress: 0,
    error: null,
  };
  await persistModelState(next);
  return next;
}

export async function downloadSelectedLocalModel(state, onProgress) {
  if (Platform.OS === "web") {
    throw new Error("Local model downloads need a native build.");
  }

  const preset = LOCAL_MODEL_PRESETS.find((item) => item.id === state.selectedPresetId);
  if (!preset) {
    throw new Error("Choose a local model preset first.");
  }

  await FileSystem.makeDirectoryAsync(MODEL_DIR, { intermediates: true });
  const targetUri = `${MODEL_DIR}/${preset.filename}`;

  const task = FileSystem.createDownloadResumable(
    preset.url,
    targetUri,
    {},
    (progressEvent) => {
      const total = progressEvent.totalBytesExpectedToWrite || 0;
      const progress = total
        ? progressEvent.totalBytesWritten / total
        : 0;
      onProgress?.(progress);
    }
  );

  const result = await task.downloadAsync();
  const info = await FileSystem.getInfoAsync(result.uri, { size: true });

  const next = {
    selectedPresetId: preset.id,
    downloadedModel: {
      presetId: preset.id,
      label: preset.label,
      provider: preset.provider,
      uri: result.uri,
      sizeBytes: info.size || null,
      downloadedAt: new Date().toISOString(),
    },
    downloadStatus: "ready",
    progress: 1,
    error: null,
  };

  await persistModelState(next);
  return next;
}

export async function deleteDownloadedLocalModel(state) {
  if (state?.downloadedModel?.uri) {
    const info = await FileSystem.getInfoAsync(state.downloadedModel.uri);
    if (info.exists) {
      await FileSystem.deleteAsync(state.downloadedModel.uri, { idempotent: true });
    }
  }

  const next = {
    selectedPresetId: state?.selectedPresetId || LOCAL_MODEL_PRESETS[0].id,
    downloadedModel: null,
    downloadStatus: "idle",
    progress: 0,
    error: null,
  };

  await persistModelState(next);
  return next;
}

export function getSelectedLocalModelPreset(selectedPresetId) {
  return (
    LOCAL_MODEL_PRESETS.find((item) => item.id === selectedPresetId) ||
    LOCAL_MODEL_PRESETS[0]
  );
}

async function persistModelState(state) {
  await AsyncStorage.setItem(
    MODEL_STATE_KEY,
    JSON.stringify({
      selectedPresetId: state.selectedPresetId,
      downloadedModel: state.downloadedModel,
    })
  );
}

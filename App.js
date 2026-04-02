import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  SafeAreaView,
  Share,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "react-native";
import { StatusBar as ExpoStatusBar } from "expo-status-bar";
import * as ImagePicker from "expo-image-picker";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";

import { BackupRestoreModal } from "./src/components/BackupRestoreModal";
import { TaskCard } from "./src/components/TaskCard";
import { TaskEditorModal } from "./src/components/TaskEditorModal";
import {
  clearAiPreferences,
  DEFAULT_GEMINI_MODEL,
  getAiStorageCopy,
  loadAiPreferences,
  saveAiPreferences,
} from "./src/lib/aiConfig";
import { parseTaskInput } from "./src/lib/aiTaskParser";
import {
  buildConflictMap,
  loadCalendarSnapshot,
  removeTaskCalendarEvent,
  summarizeCalendarSnapshot,
  syncTasksWithDeviceCalendar,
} from "./src/lib/calendarSync";
import {
  advanceTaskToNextOccurrence,
  formatLongDate,
  isDueToday,
  isFutureTask,
  isOverdueTask,
  sortTasks,
} from "./src/lib/date";
import { parseTasksFromImageAsset } from "./src/lib/imageTaskParser";
import {
  deleteDownloadedLocalModel,
  downloadSelectedLocalModel,
  getSelectedLocalModelPreset,
  loadLocalModelState,
  LOCAL_MODEL_PRESETS,
  saveSelectedLocalModelPreset,
} from "./src/lib/localModelManager";
import {
  chatWithDownloadedModel,
  releaseLocalModelContext,
} from "./src/lib/localLlamaEngine";
import {
  cancelTaskNotification,
  syncTaskNotification,
  warmNotifications,
} from "./src/lib/notifications";
import { findScheduleSuggestion } from "./src/lib/scheduling";
import { speakTaskSummary, stopSpeaking } from "./src/lib/speech";
import { loadSettings, loadTasks, saveSettings, saveTasks } from "./src/lib/storage";
import { createTheme } from "./src/theme";

const EMPTY_DRAFT = {
  id: null,
  title: "",
  description: "",
  dueDate: null,
  recurrence: "none",
  durationMinutes: 30,
  completed: false,
  notificationId: null,
  calendarEventId: null,
};

const DEFAULT_SMART_ADD_MESSAGE =
  "Smart Add can use Gemini when you add a key in Settings or set EXPO_PUBLIC_GEMINI_API_KEY.";

const DEFAULT_VOICE_MESSAGE =
  "Voice capture needs a development build because speech recognition uses native APIs.";

const DEFAULT_CALENDAR_MESSAGE =
  "Calendar sync is ready when you grant calendar permission.";

const HAS_ENV_GEMINI_KEY = Boolean(process.env.EXPO_PUBLIC_GEMINI_API_KEY);

export default function App() {
  const systemScheme = useColorScheme();
  const [activeTab, setActiveTab] = useState("Today");
  const [tasks, setTasks] = useState([]);
  const [themePreference, setThemePreference] = useState("system");
  const [aiMode, setAiMode] = useState("auto");
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [geminiModel, setGeminiModel] = useState(DEFAULT_GEMINI_MODEL);
  const [localModelState, setLocalModelState] = useState({
    selectedPresetId: LOCAL_MODEL_PRESETS[0].id,
    downloadedModel: null,
    downloadStatus: "idle",
    progress: 0,
    error: null,
  });
  const [localChatDraft, setLocalChatDraft] = useState("What should I finish first tomorrow?");
  const [localChatResult, setLocalChatResult] = useState("");
  const [localChatState, setLocalChatState] = useState({
    loading: false,
    message: "Use this to test the downloaded local model directly.",
    tone: "idle",
  });
  const [aiSettingsStatus, setAiSettingsStatus] = useState({
    tone: HAS_ENV_GEMINI_KEY ? "success" : "idle",
    message: HAS_ENV_GEMINI_KEY
      ? "Gemini is already available from EXPO_PUBLIC_GEMINI_API_KEY. Save a key here only if you want to override it."
      : `Gemini is optional. ${getAiStorageCopy()}`,
  });
  const [editorVisible, setEditorVisible] = useState(false);
  const [backupModalVisible, setBackupModalVisible] = useState(false);
  const [backupDraft, setBackupDraft] = useState("");
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [smartAddState, setSmartAddState] = useState({
    loading: false,
    message: DEFAULT_SMART_ADD_MESSAGE,
    source: "idle",
  });
  const [voiceState, setVoiceState] = useState({
    listening: false,
    transcript: "",
    message: DEFAULT_VOICE_MESSAGE,
    source: "idle",
  });
  const [calendarState, setCalendarState] = useState({
    loading: false,
    syncing: false,
    message: DEFAULT_CALENDAR_MESSAGE,
    plannerCalendarId: null,
    importedEvents: [],
    conflictsByTaskId: {},
    syncedAt: null,
  });
  const [hydrated, setHydrated] = useState(false);
  const hydratedRef = useRef(false);
  const draftRef = useRef(EMPTY_DRAFT);
  const voiceSessionRef = useRef({
    target: "title",
    base: "",
  });

  const resolvedScheme =
    themePreference === "system" ? systemScheme ?? "light" : themePreference;
  const theme = createTheme(resolvedScheme);

  useSpeechRecognitionEvent("start", () => {
    setVoiceState((current) => ({
      ...current,
      listening: true,
      message: "Listening now. Speak naturally.",
      source: "active",
    }));
  });

  useSpeechRecognitionEvent("end", () => {
    setVoiceState((current) => ({
      ...current,
      listening: false,
      message:
        current.transcript ||
        "Voice capture stopped. If nothing appeared, try again in a development build.",
      source: current.transcript ? "success" : current.source,
    }));
  });

  useSpeechRecognitionEvent("result", (event) => {
    const transcript = event?.results?.[0]?.transcript?.trim();
    if (!transcript) {
      return;
    }

    const { target, base } = voiceSessionRef.current;
    const merged = [base, transcript].filter(Boolean).join(base ? " " : "");

    setDraft((current) => ({
      ...current,
      [target]: merged,
    }));
    setVoiceState((current) => ({
      ...current,
      transcript,
      message: event?.isFinal
        ? "Voice captured. Review it or tap Smart add."
        : "Listening now. Speak naturally.",
      source: event?.isFinal ? "success" : "active",
    }));
  });

  useSpeechRecognitionEvent("error", (event) => {
    setVoiceState((current) => ({
      ...current,
      listening: false,
      message:
        event?.message ||
        "Voice capture is unavailable on this build or device right now.",
      source: "error",
    }));
  });

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      const fallbackSettings = {
        themePreference: "system",
        aiMode: "auto",
      };
      const fallbackAiPreferences = {
        geminiApiKey: "",
        geminiModel: DEFAULT_GEMINI_MODEL,
      };
      const fallbackLocalModelState = {
        selectedPresetId: LOCAL_MODEL_PRESETS[0].id,
        downloadedModel: null,
        downloadStatus: "idle",
        progress: 0,
        error: null,
      };

      try {
        try {
          await warmNotifications();
        } catch (error) {
          // Startup should continue even if notification channels fail to initialize.
        }

        const [
          storedTasks,
          storedSettings,
          storedAiPreferences,
          storedLocalModelState,
        ] = await Promise.all([
          loadTasks(),
          loadSettings(),
          loadAiPreferences(),
          loadLocalModelState(),
        ]);

        if (!active) {
          return;
        }

        setTasks(storedTasks);
        setThemePreference(storedSettings.themePreference);
        setAiMode(storedSettings.aiMode);
        setGeminiApiKey(storedAiPreferences.geminiApiKey);
        setGeminiModel(storedAiPreferences.geminiModel);
        setLocalModelState(storedLocalModelState);
        setAiSettingsStatus({
          tone: storedAiPreferences.geminiApiKey || HAS_ENV_GEMINI_KEY ? "success" : "idle",
          message: storedAiPreferences.geminiApiKey
            ? `Gemini is ready from in-app settings. ${getAiStorageCopy()}`
            : HAS_ENV_GEMINI_KEY
              ? "Gemini is already available from EXPO_PUBLIC_GEMINI_API_KEY. Save a key here only if you want to override it."
              : `Gemini is optional. ${getAiStorageCopy()}`,
        });

        const conflictsByTaskId = buildConflictMap(storedTasks, []);
        setCalendarState((current) => ({
          ...current,
          conflictsByTaskId,
        }));
      } catch (error) {
        if (!active) {
          return;
        }

        setTasks([]);
        setThemePreference(fallbackSettings.themePreference);
        setAiMode(fallbackSettings.aiMode);
        setGeminiApiKey(fallbackAiPreferences.geminiApiKey);
        setGeminiModel(fallbackAiPreferences.geminiModel);
        setLocalModelState(fallbackLocalModelState);
        setAiSettingsStatus({
          tone: "error",
          message:
            "Startup recovered from a device storage issue. The planner opened with safe defaults.",
        });
        setCalendarState((current) => ({
          ...current,
          conflictsByTaskId: {},
        }));
      } finally {
        if (!active) {
          return;
        }

        setHydrated(true);
        hydratedRef.current = true;
      }
    }

    bootstrap();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) {
      return;
    }

    saveTasks(tasks);
  }, [tasks]);

  useEffect(() => {
    if (!hydratedRef.current) {
      return;
    }

    saveSettings({ themePreference, aiMode });
  }, [themePreference, aiMode]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    setCalendarState((current) => ({
      ...current,
      conflictsByTaskId: buildConflictMap(tasks, current.importedEvents),
    }));
  }, [tasks]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      try {
        ExpoSpeechRecognitionModule.abort();
      } catch (error) {
        // Ignore cleanup errors when speech recognition is unavailable.
      }
    };
  }, []);

  const openComposer = () => {
    setDraft(EMPTY_DRAFT);
    setSmartAddState({
      loading: false,
      message: DEFAULT_SMART_ADD_MESSAGE,
      source: "idle",
    });
    setVoiceState({
      listening: false,
      transcript: "",
      message: DEFAULT_VOICE_MESSAGE,
      source: "idle",
    });
    setEditorVisible(true);
  };

  const openEditor = (task) => {
    setDraft({
      id: task.id,
      title: task.title,
      description: task.description,
      dueDate: task.dueDate,
      recurrence: task.recurrence,
      durationMinutes: task.durationMinutes ?? 30,
      completed: task.completed,
      notificationId: task.notificationId ?? null,
      calendarEventId: task.calendarEventId ?? null,
    });
    setSmartAddState({
      loading: false,
      message: "Smart Add can update this task from a natural-language prompt.",
      source: "idle",
    });
    setVoiceState({
      listening: false,
      transcript: "",
      message: "Voice can append more detail to this task.",
      source: "idle",
    });
    setEditorVisible(true);
  };

  const closeEditor = () => {
    stopSpeaking();
    try {
      ExpoSpeechRecognitionModule.abort();
    } catch (error) {
      // Ignore when speech recognition is unavailable in the current runtime.
    }
    setDraft(EMPTY_DRAFT);
    setSmartAddState({
      loading: false,
      message: DEFAULT_SMART_ADD_MESSAGE,
      source: "idle",
    });
    setVoiceState({
      listening: false,
      transcript: "",
      message: DEFAULT_VOICE_MESSAGE,
      source: "idle",
    });
    setEditorVisible(false);
  };

  const handleSmartAdd = async () => {
    const source = `${draft.title} ${draft.description}`.trim();

    if (!source) {
      Alert.alert("Nothing to parse", "Add a quick sentence first, then tap Smart add.");
      return;
    }

    setSmartAddState({
      loading: true,
      message: "Parsing your task...",
      source: "loading",
    });

    const parsed = await parseTaskInput(source, {
      aiMode,
      downloadedModel: localModelState.downloadedModel,
    });

    setDraft((current) => ({
      ...current,
      title: parsed.title || current.title,
      description:
        parsed.description !== undefined ? parsed.description : current.description,
      dueDate: parsed.dueDate ?? current.dueDate,
      recurrence: parsed.recurrence ?? current.recurrence,
    }));
    setSmartAddState({
      loading: false,
      message: parsed.message,
      source: parsed.source,
    });
  };

  const handleVoiceToggle = async () => {
    if (voiceState.listening) {
      ExpoSpeechRecognitionModule.stop();
      return;
    }

    const currentDraft = draftRef.current;
    const target = currentDraft.title.trim() ? "description" : "title";

    voiceSessionRef.current = {
      target,
      base: currentDraft[target]?.trim() ?? "",
    };

    setVoiceState({
      listening: false,
      transcript: "",
      message: "Preparing voice capture...",
      source: "loading",
    });

    try {
      const permissions = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permissions.granted) {
        setVoiceState({
          listening: false,
          transcript: "",
          message: "Microphone or speech permission was not granted.",
          source: "error",
        });
        return;
      }

      ExpoSpeechRecognitionModule.start({
        lang: "en-US",
        interimResults: true,
        maxAlternatives: 1,
        continuous: false,
        addsPunctuation: true,
      });
    } catch (error) {
      setVoiceState({
        listening: false,
        transcript: "",
        message:
          "Voice capture needs a development build. Run `npm run android` or `npm run ios` after prebuild.",
        source: "error",
      });
    }
  };

  const handleSpeakDraft = () => {
    if (!draft.title.trim() && !draft.description.trim()) {
      Alert.alert("Nothing to read", "Add some task text first, then try read aloud.");
      return;
    }

    speakTaskSummary({
      title: draft.title || "Untitled task",
      description: draft.description,
      dueDate: draft.dueDate,
      recurrence: draft.recurrence,
    });
  };

  const handleSpeakTask = (task) => {
    speakTaskSummary(task);
  };

  const handleApplyScheduleSuggestion = () => {
    if (!scheduleSuggestion?.suggestedDate) {
      return;
    }

    setDraft((current) => ({
      ...current,
      dueDate: scheduleSuggestion.suggestedDate,
      durationMinutes: scheduleSuggestion.durationMinutes,
    }));
  };

  const handleBulkImport = async () => {
    const lines = draft.description
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      Alert.alert(
        "Need multiple lines",
        "Paste two or more task lines into the description field to bulk import."
      );
      return;
    }

    setSmartAddState({
      loading: true,
      message: `Importing ${lines.length} lines into tasks...`,
      source: "loading",
    });

    const now = new Date().toISOString();
    const importedTasks = [];

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const parsed = await parseTaskInput(line, {
        aiMode,
        downloadedModel: localModelState.downloadedModel,
      });

      let nextTask = {
        id: `${Date.now()}-${index}`,
        title: parsed.title || line,
        description: parsed.description || "",
        dueDate: parsed.dueDate ?? null,
        recurrence: parsed.recurrence ?? "none",
        durationMinutes: draft.durationMinutes ?? 30,
        completed: false,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
        notificationId: null,
        calendarEventId: null,
      };

      nextTask = await syncTaskNotification(nextTask, null);
      importedTasks.push(nextTask);
    }

    setTasks((current) => sortTasks([...importedTasks, ...current]));
    setSmartAddState({
      loading: false,
      message: `Imported ${importedTasks.length} tasks from your pasted notes.`,
      source: "success",
    });
    closeEditor();
    Alert.alert("Tasks imported", `Created ${importedTasks.length} tasks from your notes.`);
  };

  const handleImportImage = async () => {
    setSmartAddState({
      loading: true,
      message: "Opening your image library...",
      source: "loading",
    });

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setSmartAddState({
          loading: false,
          message: "Photo library permission was not granted.",
          source: "error",
        });
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.8,
        base64: true,
      });

      if (result.canceled || !result.assets?.length) {
        setSmartAddState({
          loading: false,
          message: "Image import was canceled.",
          source: "idle",
        });
        return;
      }

      const parsedTasks = await parseTasksFromImageAsset(result.assets[0]);
      if (!parsedTasks.length) {
        setSmartAddState({
          loading: false,
          message: "No clear tasks were found in that image.",
          source: "error",
        });
        return;
      }

      if (parsedTasks.length === 1) {
        const first = parsedTasks[0];
        setDraft((current) => ({
          ...current,
          title: first.title || current.title,
          description: first.description || current.description,
          dueDate: first.dueDate ?? current.dueDate,
          recurrence: first.recurrence ?? current.recurrence,
        }));
        setSmartAddState({
          loading: false,
          message: "Image parsed into the current draft.",
          source: "gemini",
        });
        return;
      }

      const now = new Date().toISOString();
      const createdTasks = [];
      for (let index = 0; index < parsedTasks.length; index += 1) {
        const parsed = parsedTasks[index];
        let nextTask = {
          id: `${Date.now()}-image-${index}`,
          title: parsed.title,
          description: parsed.description,
          dueDate: parsed.dueDate,
          recurrence: parsed.recurrence,
          durationMinutes: 30,
          completed: false,
          completedAt: null,
          createdAt: now,
          updatedAt: now,
          notificationId: null,
          calendarEventId: null,
        };
        nextTask = await syncTaskNotification(nextTask, null);
        createdTasks.push(nextTask);
      }

      setTasks((current) => sortTasks([...createdTasks, ...current]));
      setSmartAddState({
        loading: false,
        message: `Imported ${createdTasks.length} tasks from the selected image.`,
        source: "gemini",
      });
      closeEditor();
    } catch (error) {
      setSmartAddState({
        loading: false,
        message: error?.message || "Image import failed.",
        source: "error",
      });
    }
  };

  const handleSharePlanner = async () => {
    const message = buildPlannerShareText({
      tasks,
      analytics,
      calendarState,
    });

    await Share.share({
      title: "Daily Planner summary",
      message,
    });
  };

  const handleSaveAiSettings = async () => {
    try {
      const saved = await saveAiPreferences({
        geminiApiKey,
        geminiModel,
      });

      setGeminiApiKey(saved.geminiApiKey);
      setGeminiModel(saved.geminiModel);
      setAiSettingsStatus({
        tone: saved.geminiApiKey ? "success" : "idle",
        message: saved.geminiApiKey
          ? `Gemini saved in app settings with ${saved.geminiModel}. ${getAiStorageCopy()}`
          : `Gemini key cleared from in-app settings. ${getAiStorageCopy()}`,
      });
      setSmartAddState({
        loading: false,
        message: saved.geminiApiKey
          ? `Gemini is ready with ${saved.geminiModel}.`
          : DEFAULT_SMART_ADD_MESSAGE,
        source: saved.geminiApiKey ? "success" : "idle",
      });
    } catch (error) {
      setAiSettingsStatus({
        tone: "error",
        message: "AI settings could not be saved on this device.",
      });
    }
  };

  const handleClearAiSettings = async () => {
    try {
      const cleared = await clearAiPreferences();
      setGeminiApiKey(cleared.geminiApiKey);
      setGeminiModel(cleared.geminiModel);
      setAiSettingsStatus({
        tone: HAS_ENV_GEMINI_KEY ? "success" : "idle",
        message: HAS_ENV_GEMINI_KEY
          ? "Gemini key removed from in-app settings. The app will keep using EXPO_PUBLIC_GEMINI_API_KEY."
          : `Gemini key removed from app settings. ${getAiStorageCopy()}`,
      });
      setSmartAddState({
        loading: false,
        message: DEFAULT_SMART_ADD_MESSAGE,
        source: "idle",
      });
    } catch (error) {
      setAiSettingsStatus({
        tone: "error",
        message: "AI settings could not be cleared on this device.",
      });
    }
  };

  const handleSelectLocalModelPreset = async (presetId) => {
    await releaseLocalModelContext();
    const next = await saveSelectedLocalModelPreset(presetId);
    setLocalModelState((current) => ({
      ...current,
      ...next,
    }));
  };

  const handleDownloadLocalModel = async () => {
    setLocalModelState((current) => ({
      ...current,
      downloadStatus: "downloading",
      progress: 0,
      error: null,
    }));

    try {
      const next = await downloadSelectedLocalModel(localModelState, (progress) => {
        setLocalModelState((current) => ({
          ...current,
          downloadStatus: "downloading",
          progress,
        }));
      });

      setLocalModelState(next);
    } catch (error) {
      setLocalModelState((current) => ({
        ...current,
        downloadStatus: "error",
        error: error?.message || "Local model download failed.",
      }));
    }
  };

  const handleDeleteLocalModel = async () => {
    await releaseLocalModelContext();
    const next = await deleteDownloadedLocalModel(localModelState);
    setLocalModelState(next);
  };

  const handleRunLocalChat = async () => {
    if (!localChatDraft.trim()) {
      setLocalChatState({
        loading: false,
        tone: "error",
        message: "Type a short planner question first.",
      });
      return;
    }

    setLocalChatState({
      loading: true,
      tone: "idle",
      message: "Running the downloaded local model...",
    });

    try {
      const result = await chatWithDownloadedModel(
        localChatDraft.trim(),
        localModelState.downloadedModel
      );
      setLocalChatResult(result.text || "(No text returned)");
      setLocalChatState({
        loading: false,
        tone: "success",
        message: "Local model responded successfully.",
      });
    } catch (error) {
      setLocalChatResult("");
      setLocalChatState({
        loading: false,
        tone: "error",
        message: error?.message || "Local model chat failed.",
      });
    }
  };

  const handleExportBackup = async () => {
    const backup = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        tasks,
        settings: { themePreference },
      },
      null,
      2
    );

    await Share.share({
      title: "Daily Planner backup",
      message: backup,
    });
  };

  const handleImportBackup = async () => {
    try {
      const parsed = JSON.parse(backupDraft);
      const importedTasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
      const nextTheme = parsed?.settings?.themePreference ?? "system";
      const normalizeDate = (value) => {
        if (!value) {
          return null;
        }

        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? null : date.toISOString();
      };

      const restoredTasks = [];
      const now = new Date().toISOString();

      for (const task of tasks) {
        await cancelTaskNotification(task.notificationId);
        await removeTaskCalendarEvent(task.calendarEventId);
      }

      for (let index = 0; index < importedTasks.length; index += 1) {
        const task = importedTasks[index] ?? {};
        let restoredTask = {
          id: task.id ? String(task.id) : `${Date.now()}-restore-${index}`,
          title: String(task.title || `Imported task ${index + 1}`).trim(),
          description: String(task.description || "").trim(),
          dueDate: normalizeDate(task.dueDate),
          recurrence: ["none", "daily", "weekly", "monthly"].includes(task.recurrence)
            ? task.recurrence
            : "none",
          durationMinutes: Number.isFinite(task.durationMinutes) ? task.durationMinutes : 30,
          completed: Boolean(task.completed),
          completedAt: task.completed
            ? normalizeDate(task.completedAt) ?? now
            : null,
          createdAt: normalizeDate(task.createdAt) ?? now,
          updatedAt: now,
          notificationId: null,
          calendarEventId: null,
        };

        restoredTask = await syncTaskNotification(restoredTask, null);
        restoredTasks.push(restoredTask);
      }

      setTasks(sortTasks(restoredTasks));
      setThemePreference(
        ["system", "light", "dark"].includes(nextTheme) ? nextTheme : "system"
      );
      setBackupDraft("");
      setBackupModalVisible(false);
      Alert.alert("Backup imported", `Restored ${restoredTasks.length} tasks.`);
    } catch (error) {
      Alert.alert("Import failed", "That backup JSON could not be parsed.");
    }
  };

  const handleRefreshCalendar = async () => {
    setCalendarState((current) => ({
      ...current,
      loading: true,
      message: "Loading upcoming calendar events...",
    }));

    try {
      const snapshot = await loadCalendarSnapshot(calendarState.plannerCalendarId);
      const conflictsByTaskId = buildConflictMap(tasks, snapshot.importedEvents);

      setCalendarState((current) => ({
        ...current,
        loading: false,
        plannerCalendarId: snapshot.plannerCalendarId,
        importedEvents: snapshot.importedEvents,
        conflictsByTaskId,
        message: summarizeCalendarSnapshot(snapshot.importedEvents, conflictsByTaskId),
      }));
    } catch (error) {
      setCalendarState((current) => ({
        ...current,
        loading: false,
        message:
          error?.message ||
          "Calendar events could not be loaded on this device right now.",
      }));
    }
  };

  const handleSyncTasksToCalendar = async () => {
    setCalendarState((current) => ({
      ...current,
      syncing: true,
      message: "Syncing tasks into your device calendar...",
    }));

    try {
      const syncResult = await syncTasksWithDeviceCalendar(tasks);
      setTasks(sortTasks(syncResult.tasks));

      const snapshot = await loadCalendarSnapshot(syncResult.plannerCalendarId);
      const conflictsByTaskId = buildConflictMap(syncResult.tasks, snapshot.importedEvents);

      setCalendarState((current) => ({
        ...current,
        syncing: false,
        plannerCalendarId: syncResult.plannerCalendarId,
        importedEvents: snapshot.importedEvents,
        conflictsByTaskId,
        syncedAt: syncResult.syncedAt,
        message: summarizeCalendarSnapshot(snapshot.importedEvents, conflictsByTaskId),
      }));
    } catch (error) {
      setCalendarState((current) => ({
        ...current,
        syncing: false,
        message:
          error?.message ||
          "Task sync failed because calendar access is unavailable right now.",
      }));
    }
  };

  const handleSaveTask = async () => {
    if (!draft.title.trim()) {
      Alert.alert("Title required", "Give the task a title before saving it.");
      return;
    }

    const now = new Date().toISOString();
    const previous = tasks.find((task) => task.id === draft.id) ?? null;

    let nextTask = {
      id: draft.id ?? `${Date.now()}`,
      title: draft.title.trim(),
      description: draft.description.trim(),
      dueDate: draft.dueDate,
      recurrence: draft.recurrence,
      durationMinutes: draft.durationMinutes ?? 30,
      completed: draft.completed,
      completedAt: previous?.completedAt ?? null,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
      notificationId: draft.notificationId ?? null,
      calendarEventId: previous?.calendarEventId ?? draft.calendarEventId ?? null,
    };

    if ((!nextTask.dueDate || nextTask.completed) && previous?.calendarEventId) {
      await removeTaskCalendarEvent(previous.calendarEventId);
      nextTask.calendarEventId = null;
    }

    nextTask = await syncTaskNotification(nextTask, previous?.notificationId);

    if (previous) {
      setTasks((current) =>
        sortTasks(
          current.map((task) => {
            if (task.id !== previous.id) {
              return task;
            }

            return nextTask;
          })
        )
      );
    } else {
      setTasks((current) => sortTasks([nextTask, ...current]));
    }

    closeEditor();
  };

  const handleDeleteTask = (task) => {
    Alert.alert("Delete task", `Remove "${task.title}" from your planner?`, [
      {
        text: "Cancel",
        style: "cancel",
      },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          await removeTaskCalendarEvent(task.calendarEventId);
          await syncTaskNotification(
            {
              ...task,
              dueDate: null,
              completed: true,
              calendarEventId: null,
            },
            task.notificationId
          );
          setTasks((current) => current.filter((item) => item.id !== task.id));
        },
      },
    ]);
  };

  const handleToggleTask = async (task) => {
    let nextTask;

    if (task.recurrence !== "none" && task.dueDate) {
      nextTask = advanceTaskToNextOccurrence(task);
    } else {
      nextTask = {
        ...task,
        completed: !task.completed,
        completedAt: task.completed ? null : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    if (nextTask.completed && nextTask.calendarEventId) {
      await removeTaskCalendarEvent(nextTask.calendarEventId);
      nextTask = {
        ...nextTask,
        calendarEventId: null,
      };
    }

    nextTask = await syncTaskNotification(nextTask, task.notificationId);

    setTasks((current) =>
      sortTasks(
        current.map((item) => {
          if (item.id !== task.id) {
            return item;
          }

          return nextTask;
        })
      )
    );
  };

  const handleClearCompleted = () => {
    Alert.alert("Clear completed", "Delete every completed task from this device?", [
      {
        text: "Cancel",
        style: "cancel",
      },
      {
        text: "Clear",
        style: "destructive",
        onPress: async () => {
          const completed = tasks.filter((task) => task.completed);
          await Promise.all(
            completed.map((task) =>
              Promise.all([
                removeTaskCalendarEvent(task.calendarEventId),
                syncTaskNotification(
                  {
                    ...task,
                    dueDate: null,
                    completed: true,
                    calendarEventId: null,
                  },
                  task.notificationId
                ),
              ])
            )
          );
          setTasks((current) => current.filter((task) => !task.completed));
        },
      },
    ]);
  };

  const openCount = tasks.filter((task) => !task.completed).length;
  const dueTodayCount = tasks.filter(
    (task) => !task.completed && (isDueToday(task) || isOverdueTask(task))
  ).length;
  const recurringCount = tasks.filter(
    (task) => !task.completed && task.recurrence !== "none"
  ).length;

  const todayTasks = sortTasks(
    tasks.filter(
      (task) => !task.completed && (!task.dueDate || isDueToday(task) || isOverdueTask(task))
    )
  );
  const upcomingTasks = sortTasks(
    tasks.filter((task) => !task.completed && isFutureTask(task))
  );
  const completedTasks = sortTasks(tasks.filter((task) => task.completed)).reverse();
  const analytics = buildAnalytics(tasks);
  const scheduleSuggestion = editorVisible
    ? findScheduleSuggestion({
        draft,
        tasks,
        importedEvents: calendarState.importedEvents,
      })
    : null;

  if (!hydrated) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
        <StatusBar barStyle={theme.statusBar} />
        <ExpoStatusBar style={theme.expoStatusBar} />
        <View style={[styles.flex, styles.centered]}>
          <Text style={[styles.loadingTitle, { color: theme.textPrimary }]}>
            Building your day
          </Text>
          <Text style={[styles.loadingCopy, { color: theme.textMuted }]}>
            Loading your planner from local storage.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={theme.statusBar} />
      <ExpoStatusBar style={theme.expoStatusBar} />

      <View style={[styles.flex, { backgroundColor: theme.background }]}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.hero,
              {
                backgroundColor: theme.hero,
                borderColor: theme.borderStrong,
                shadowColor: theme.shadow,
              },
            ]}
          >
            <Text style={[styles.heroEyebrow, { color: theme.accent }]}>
              React Native rebuild
            </Text>
            <Text style={[styles.heroTitle, { color: theme.textPrimary }]}>
              Daily Planner
            </Text>
            <Text style={[styles.heroCopy, { color: theme.textSecondary }]}>
              {formatLongDate(new Date())}
            </Text>

            <View style={styles.statsRow}>
              <StatCard label="Open" value={openCount} theme={theme} />
              <StatCard label="Due today" value={dueTodayCount} theme={theme} />
              <StatCard label="Recurring" value={recurringCount} theme={theme} />
            </View>
          </View>

          <View
            style={[
              styles.tabs,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            {["Today", "Upcoming", "Settings"].map((tab) => {
              const active = activeTab === tab;
              return (
                <Pressable
                  key={tab}
                  onPress={() => setActiveTab(tab)}
                  style={[
                    styles.tabButton,
                    active && {
                      backgroundColor: theme.tabActive,
                      borderColor: theme.borderStrong,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabLabel,
                      { color: active ? theme.textPrimary : theme.textMuted },
                    ]}
                  >
                    {tab}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {activeTab === "Today" ? (
            <PlannerSection
              title="Today"
              subtitle="Focus, inbox, and anything overdue in one place."
              emptyTitle="Nothing urgent"
              emptyCopy="Add a task or set a due date to build today’s plan."
              theme={theme}
              tasks={todayTasks}
              conflictsByTaskId={calendarState.conflictsByTaskId}
              onEdit={openEditor}
              onDelete={handleDeleteTask}
              onSpeak={handleSpeakTask}
              onToggle={handleToggleTask}
            />
          ) : null}

          {activeTab === "Upcoming" ? (
            <PlannerSection
              title="Upcoming"
              subtitle="Future tasks sorted by their next due time."
              emptyTitle="No future tasks yet"
              emptyCopy="Tasks with a due date after today will land here."
              theme={theme}
              tasks={upcomingTasks}
              conflictsByTaskId={calendarState.conflictsByTaskId}
              onEdit={openEditor}
              onDelete={handleDeleteTask}
              onSpeak={handleSpeakTask}
              onToggle={handleToggleTask}
            />
          ) : null}

          {activeTab === "Settings" ? (
            <SettingsPanel
              theme={theme}
              themePreference={themePreference}
              aiMode={aiMode}
              geminiApiKey={geminiApiKey}
              geminiModel={geminiModel}
              localModelState={localModelState}
              localChatDraft={localChatDraft}
              localChatResult={localChatResult}
              localChatState={localChatState}
              aiSettingsStatus={aiSettingsStatus}
              onChangeTheme={setThemePreference}
              onChangeAiMode={setAiMode}
              onChangeGeminiApiKey={setGeminiApiKey}
              onChangeGeminiModel={setGeminiModel}
              onChangeLocalChatDraft={setLocalChatDraft}
              onSelectLocalModelPreset={handleSelectLocalModelPreset}
              onDownloadLocalModel={handleDownloadLocalModel}
              onDeleteLocalModel={handleDeleteLocalModel}
              onRunLocalChat={handleRunLocalChat}
              onSaveAiSettings={handleSaveAiSettings}
              onClearAiSettings={handleClearAiSettings}
              completedTasks={completedTasks}
              analytics={analytics}
              calendarState={calendarState}
              onExportBackup={handleExportBackup}
              onOpenBackupRestore={() => setBackupModalVisible(true)}
              onRefreshCalendar={handleRefreshCalendar}
              onSharePlanner={handleSharePlanner}
              onSyncTasksToCalendar={handleSyncTasksToCalendar}
              onClearCompleted={handleClearCompleted}
            />
          ) : null}
        </ScrollView>

        <Pressable
          onPress={openComposer}
          style={[
            styles.fab,
            {
              backgroundColor: theme.accent,
              shadowColor: theme.shadow,
            },
          ]}
        >
          <Text style={styles.fabLabel}>New Task</Text>
        </Pressable>
      </View>

      <TaskEditorModal
        visible={editorVisible}
        draft={draft}
        setDraft={setDraft}
        onClose={closeEditor}
        onSave={handleSaveTask}
        onSmartAdd={handleSmartAdd}
        onBulkImport={handleBulkImport}
        onImportImage={handleImportImage}
        onSpeakDraft={handleSpeakDraft}
        onApplyScheduleSuggestion={handleApplyScheduleSuggestion}
        onVoiceToggle={handleVoiceToggle}
        scheduleSuggestion={scheduleSuggestion}
        smartAddState={smartAddState}
        voiceState={voiceState}
        theme={theme}
      />
      <BackupRestoreModal
        visible={backupModalVisible}
        value={backupDraft}
        onChange={setBackupDraft}
        onClose={() => {
          setBackupDraft("");
          setBackupModalVisible(false);
        }}
        onImport={handleImportBackup}
        theme={theme}
      />
    </SafeAreaView>
  );
}

function StatCard({ label, value, theme }) {
  return (
    <View
      style={[
        styles.statCard,
        {
          backgroundColor: theme.card,
          borderColor: theme.border,
        },
      ]}
    >
      <Text style={[styles.statValue, { color: theme.textPrimary }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: theme.textMuted }]}>{label}</Text>
    </View>
  );
}

function AnalyticsMetric({ label, value, theme }) {
  return (
    <View
      style={[
        styles.analyticsCard,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
      ]}
    >
      <Text style={[styles.analyticsValue, { color: theme.textPrimary }]}>{value}</Text>
      <Text style={[styles.analyticsLabel, { color: theme.textMuted }]}>{label}</Text>
    </View>
  );
}

function PlannerSection({
  title,
  subtitle,
  emptyTitle,
  emptyCopy,
  theme,
  tasks,
  conflictsByTaskId,
  onEdit,
  onDelete,
  onSpeak,
  onToggle,
}) {
  return (
    <View
      style={[
        styles.panel,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          shadowColor: theme.shadow,
        },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>{title}</Text>
      <Text style={[styles.sectionCopy, { color: theme.textSecondary }]}>{subtitle}</Text>

      {tasks.length ? (
        <View style={styles.taskList}>
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              theme={theme}
              conflictCount={conflictsByTaskId?.[task.id]?.length ?? 0}
              onEdit={() => onEdit(task)}
              onDelete={() => onDelete(task)}
              onSpeak={() => onSpeak(task)}
              onToggle={() => onToggle(task)}
            />
          ))}
        </View>
      ) : (
        <View
          style={[
            styles.emptyState,
            {
              backgroundColor: theme.card,
              borderColor: theme.border,
            },
          ]}
        >
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>{emptyTitle}</Text>
          <Text style={[styles.emptyCopy, { color: theme.textMuted }]}>{emptyCopy}</Text>
        </View>
      )}
    </View>
  );
}

function SettingsPanel({
  theme,
  themePreference,
  aiMode,
  geminiApiKey,
  geminiModel,
  localModelState,
  localChatDraft,
  localChatResult,
  localChatState,
  aiSettingsStatus,
  onChangeTheme,
  onChangeAiMode,
  onChangeGeminiApiKey,
  onChangeGeminiModel,
  onChangeLocalChatDraft,
  onSelectLocalModelPreset,
  onDownloadLocalModel,
  onDeleteLocalModel,
  onRunLocalChat,
  onSaveAiSettings,
  onClearAiSettings,
  completedTasks,
  analytics,
  calendarState,
  onExportBackup,
  onOpenBackupRestore,
  onRefreshCalendar,
  onSharePlanner,
  onSyncTasksToCalendar,
  onClearCompleted,
}) {
  const options = [
    { label: "System", value: "system" },
    { label: "Light", value: "light" },
    { label: "Dark", value: "dark" },
  ];
  const aiModeOptions = [
    { label: "Auto", value: "auto" },
    { label: "Local", value: "local" },
    { label: "Cloud", value: "cloud" },
    { label: "Rules", value: "fallback" },
  ];
  const selectedLocalPreset = getSelectedLocalModelPreset(localModelState.selectedPresetId);

  return (
    <View
      style={[
        styles.panel,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          shadowColor: theme.shadow,
        },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Settings</Text>
      <Text style={[styles.sectionCopy, { color: theme.textSecondary }]}>
        Theme preference, cleanup, and a quick look at what you’ve finished.
      </Text>

      <Text style={[styles.settingsLabel, { color: theme.textPrimary }]}>Theme</Text>
      <View style={styles.themeRow}>
        {options.map((option) => {
          const active = themePreference === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => onChangeTheme(option.value)}
              style={[
                styles.themeButton,
                {
                  backgroundColor: active ? theme.tabActive : theme.card,
                  borderColor: active ? theme.borderStrong : theme.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.themeButtonLabel,
                  { color: active ? theme.textPrimary : theme.textMuted },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.settingsLabel, { color: theme.textPrimary }]}>AI settings</Text>
      <Text style={[styles.sectionCopy, { color: theme.textSecondary }]}>
        Add your Gemini key here if you want Smart Add and image import without rebuilding the app.
      </Text>
      <View style={styles.themeRow}>
        {aiModeOptions.map((option) => {
          const active = aiMode === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => onChangeAiMode(option.value)}
              style={[
                styles.themeButton,
                {
                  backgroundColor: active ? theme.tabActive : theme.card,
                  borderColor: active ? theme.borderStrong : theme.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.themeButtonLabel,
                  { color: active ? theme.textPrimary : theme.textMuted },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.analyticsCopy, { color: theme.textSecondary }]}>
        `auto` prefers Gemini when available. `local` keeps Smart Add fully on-device. `cloud` forces Gemini. `rules` uses only the built-in parser.
      </Text>
      <TextInput
        value={geminiApiKey}
        onChangeText={onChangeGeminiApiKey}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Paste Gemini API key"
        placeholderTextColor={theme.textMuted}
        secureTextEntry
        style={[
          styles.settingsInput,
          {
            backgroundColor: theme.card,
            borderColor: theme.border,
            color: theme.textPrimary,
          },
        ]}
      />
      <TextInput
        value={geminiModel}
        onChangeText={onChangeGeminiModel}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={DEFAULT_GEMINI_MODEL}
        placeholderTextColor={theme.textMuted}
        style={[
          styles.settingsInput,
          {
            backgroundColor: theme.card,
            borderColor: theme.border,
            color: theme.textPrimary,
          },
        ]}
      />
      <View style={styles.themeRow}>
        <Pressable
          onPress={onSaveAiSettings}
          style={[
            styles.themeButton,
            {
              backgroundColor: theme.tabActive,
              borderColor: theme.borderStrong,
            },
          ]}
        >
          <Text style={[styles.themeButtonLabel, { color: theme.textPrimary }]}>
            Save AI settings
          </Text>
        </Pressable>
        <Pressable
          onPress={onClearAiSettings}
          style={[
            styles.themeButton,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          <Text style={[styles.themeButtonLabel, { color: theme.textPrimary }]}>
            Clear Gemini key
          </Text>
        </Pressable>
      </View>
      <Text
        style={[
          styles.analyticsCopy,
          {
            color:
              aiSettingsStatus.tone === "error"
                ? theme.dangerText
                : aiSettingsStatus.tone === "success"
                  ? theme.accent
                  : theme.textSecondary,
          },
        ]}
      >
        {aiSettingsStatus.message}
      </Text>

      <Text style={[styles.settingsLabel, { color: theme.textPrimary }]}>Local model beta</Text>
      <Text style={[styles.sectionCopy, { color: theme.textSecondary }]}>
        Download a GGUF file on demand from Hugging Face instead of bundling it in the APK. Inference wiring comes next, so this pass prepares offline model storage and selection.
      </Text>
      <View style={styles.themeRow}>
        {LOCAL_MODEL_PRESETS.map((preset) => {
          const active = localModelState.selectedPresetId === preset.id;
          return (
            <Pressable
              key={preset.id}
              onPress={() => onSelectLocalModelPreset(preset.id)}
              style={[
                styles.themeButton,
                {
                  backgroundColor: active ? theme.tabActive : theme.card,
                  borderColor: active ? theme.borderStrong : theme.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.themeButtonLabel,
                  { color: active ? theme.textPrimary : theme.textMuted },
                ]}
              >
                {preset.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.analyticsCopy, { color: theme.textSecondary }]}>
        {selectedLocalPreset.provider} • {selectedLocalPreset.sizeLabel}
      </Text>
      <View style={styles.themeRow}>
        <Pressable
          onPress={onDownloadLocalModel}
          style={[
            styles.themeButton,
            {
              backgroundColor: theme.tabActive,
              borderColor: theme.borderStrong,
            },
          ]}
        >
          <Text style={[styles.themeButtonLabel, { color: theme.textPrimary }]}>
            {localModelState.downloadStatus === "downloading"
              ? `Downloading ${Math.round((localModelState.progress || 0) * 100)}%`
              : "Download model"}
          </Text>
        </Pressable>
        <Pressable
          onPress={onDeleteLocalModel}
          style={[
            styles.themeButton,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          <Text style={[styles.themeButtonLabel, { color: theme.textPrimary }]}>
            Delete model
          </Text>
        </Pressable>
      </View>
      <Text
        style={[
          styles.analyticsCopy,
          {
            color:
              localModelState.downloadStatus === "error"
                ? theme.dangerText
                : localModelState.downloadedModel
                  ? theme.accent
                  : theme.textSecondary,
          },
        ]}
      >
        {localModelState.error
          ? localModelState.error
          : localModelState.downloadedModel
            ? `${localModelState.downloadedModel.label} downloaded on ${new Date(localModelState.downloadedModel.downloadedAt).toLocaleString()}. File: ${localModelState.downloadedModel.uri || "missing path"}`
            : "No local model downloaded yet."}
      </Text>
      <Text style={[styles.settingsLabel, { color: theme.textPrimary }]}>Local chat test</Text>
      <Text style={[styles.sectionCopy, { color: theme.textSecondary }]}>
        Ask the downloaded local model a short planner question to verify inference without using Smart Add.
      </Text>
      <TextInput
        value={localChatDraft}
        onChangeText={onChangeLocalChatDraft}
        multiline
        placeholder="What should I finish first tomorrow?"
        placeholderTextColor={theme.textMuted}
        style={[
          styles.settingsTextarea,
          {
            backgroundColor: theme.card,
            borderColor: theme.border,
            color: theme.textPrimary,
          },
        ]}
      />
      <Pressable
        onPress={onRunLocalChat}
        style={[
          styles.clearButton,
          {
            backgroundColor: theme.tabActive,
            borderColor: theme.borderStrong,
          },
        ]}
      >
        <Text style={[styles.clearButtonLabel, { color: theme.textPrimary }]}>
          {localChatState.loading ? "Running local chat..." : "Run local chat test"}
        </Text>
      </Pressable>
      <Text
        style={[
          styles.analyticsCopy,
          {
            color:
              localChatState.tone === "error"
                ? theme.dangerText
                : localChatState.tone === "success"
                  ? theme.accent
                  : theme.textSecondary,
          },
        ]}
      >
        {localChatState.message}
      </Text>
      {localChatResult ? (
        <View
          style={[
            styles.chatResultCard,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          <Text style={[styles.chatResultText, { color: theme.textPrimary }]}>
            {localChatResult}
          </Text>
        </View>
      ) : null}

      <Pressable
        onPress={onSharePlanner}
        style={[
          styles.clearButton,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
        ]}
      >
        <Text style={[styles.clearButtonLabel, { color: theme.textPrimary }]}>
          Share planner summary
        </Text>
      </Pressable>

      <View style={styles.themeRow}>
        <Pressable
          onPress={onExportBackup}
          style={[
            styles.themeButton,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          <Text style={[styles.themeButtonLabel, { color: theme.textPrimary }]}>
            Export backup
          </Text>
        </Pressable>
        <Pressable
          onPress={onOpenBackupRestore}
          style={[
            styles.themeButton,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          <Text style={[styles.themeButtonLabel, { color: theme.textPrimary }]}>
            Restore backup
          </Text>
        </Pressable>
      </View>

      <View
        style={[
          styles.completedPanel,
          {
            backgroundColor: theme.card,
            borderColor: theme.border,
          },
        ]}
      >
        <Text style={[styles.settingsLabel, { color: theme.textPrimary }]}>
          Calendar sync
        </Text>
        <Text style={[styles.sectionCopy, { color: theme.textSecondary }]}>
          Push scheduled tasks into your device calendar and pull nearby events back for conflict detection.
        </Text>
        <View style={styles.calendarActions}>
          <Pressable
            onPress={onSyncTasksToCalendar}
            style={[
              styles.themeButton,
              {
                backgroundColor: theme.tabActive,
                borderColor: theme.borderStrong,
              },
            ]}
          >
            <Text style={[styles.themeButtonLabel, { color: theme.textPrimary }]}>
              {calendarState.syncing ? "Syncing..." : "Sync tasks"}
            </Text>
          </Pressable>
          <Pressable
            onPress={onRefreshCalendar}
            style={[
              styles.themeButton,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={[styles.themeButtonLabel, { color: theme.textPrimary }]}>
              {calendarState.loading ? "Refreshing..." : "Refresh events"}
            </Text>
          </Pressable>
        </View>
        <Text style={[styles.analyticsCopy, { color: theme.textSecondary }]}>
          {calendarState.message}
        </Text>
        {calendarState.syncedAt ? (
          <Text style={[styles.completedItem, { color: theme.textMuted }]}>
            Last synced: {new Date(calendarState.syncedAt).toLocaleString()}
          </Text>
        ) : null}
        {calendarState.importedEvents.slice(0, 3).map((event) => (
          <View
            key={event.id}
            style={[
              styles.calendarEventCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={[styles.eventTitle, { color: theme.textPrimary }]}>{event.title}</Text>
            <Text style={[styles.eventMeta, { color: theme.textMuted }]}>
              {new Date(event.startDate).toLocaleString()}
            </Text>
            {event.location ? (
              <Text style={[styles.eventMeta, { color: theme.textSecondary }]}>
                {event.location}
              </Text>
            ) : null}
          </View>
        ))}

        <Text style={[styles.settingsLabel, { color: theme.textPrimary }]}>
          Productivity dashboard
        </Text>
        <View style={styles.analyticsGrid}>
          <AnalyticsMetric label="Completion" value={analytics.completionRate} theme={theme} />
          <AnalyticsMetric label="Overdue" value={`${analytics.overdueCount}`} theme={theme} />
          <AnalyticsMetric label="Scheduled" value={`${analytics.scheduledCount}`} theme={theme} />
          <AnalyticsMetric label="This week" value={`${analytics.completedThisWeek}`} theme={theme} />
          <AnalyticsMetric label="Load" value={analytics.workloadScore} theme={theme} />
          <AnalyticsMetric label="Busiest" value={analytics.busiestDay} theme={theme} />
        </View>
        <Text style={[styles.analyticsCopy, { color: theme.textSecondary }]}>
          {analytics.summary}
        </Text>

        <Text style={[styles.settingsLabel, { color: theme.textPrimary }]}>
          Completed tasks
        </Text>
        <Text style={[styles.sectionCopy, { color: theme.textSecondary }]}>
          {completedTasks.length
            ? `${completedTasks.length} task${completedTasks.length === 1 ? "" : "s"} completed.`
            : "No completed tasks yet."}
        </Text>
        {completedTasks.slice(0, 4).map((task) => (
          <Text key={task.id} style={[styles.completedItem, { color: theme.textMuted }]}>
            {task.title}
          </Text>
        ))}
      </View>

      <Pressable
        onPress={onClearCompleted}
        style={[
          styles.clearButton,
          {
            backgroundColor: theme.dangerSoft,
            borderColor: theme.dangerBorder,
          },
        ]}
      >
        <Text style={[styles.clearButtonLabel, { color: theme.dangerText }]}>
          Clear completed tasks
        </Text>
      </Pressable>
    </View>
  );
}

function buildAnalytics(tasks) {
  const total = tasks.length;
  const completed = tasks.filter((task) => task.completed).length;
  const overdueCount = tasks.filter((task) => !task.completed && isOverdueTask(task)).length;
  const scheduledCount = tasks.filter((task) => Boolean(task.dueDate)).length;
  const now = Date.now();
  const nextWeekEnd = now + 7 * 24 * 60 * 60 * 1000;

  const startOfWeek = new Date();
  const day = startOfWeek.getDay();
  const distanceToMonday = day === 0 ? 6 : day - 1;
  startOfWeek.setDate(startOfWeek.getDate() - distanceToMonday);
  startOfWeek.setHours(0, 0, 0, 0);

  const completedThisWeek = tasks.filter((task) => {
    if (!task.completedAt) {
      return false;
    }

    const completedAt = new Date(task.completedAt);
    return completedAt.getTime() >= startOfWeek.getTime();
  }).length;

  const completionRate = total ? `${Math.round((completed / total) * 100)}%` : "0%";
  const upcomingScheduled = tasks.filter((task) => {
    if (task.completed || !task.dueDate) {
      return false;
    }

    const dueTime = new Date(task.dueDate).getTime();
    return !Number.isNaN(dueTime) && dueTime >= now && dueTime <= nextWeekEnd;
  });
  const scheduledMinutesThisWeek = upcomingScheduled.reduce(
    (sum, task) => sum + (task.durationMinutes ?? 30),
    0
  );
  const workloadScore = scheduledMinutesThisWeek
    ? `${Math.round((scheduledMinutesThisWeek / 60) * 10) / 10}h`
    : "Open";
  const workloadByDay = upcomingScheduled.reduce((bucket, task) => {
    const dueDate = new Date(task.dueDate);
    const label = dueDate.toLocaleDateString(undefined, { weekday: "short" });
    bucket[label] = (bucket[label] ?? 0) + (task.durationMinutes ?? 30);
    return bucket;
  }, {});
  const busiestDayEntry = Object.entries(workloadByDay).sort((left, right) => right[1] - left[1])[0];
  const busiestDay = busiestDayEntry ? busiestDayEntry[0] : "Open";

  let summary = "Start completing a few tasks to build your dashboard.";
  if (total) {
    summary = `${completed} of ${total} tasks are complete, ${overdueCount} still need attention, ${completedThisWeek} were finished this week, and ${workloadScore} is scheduled over the next seven days.`;
  }

  return {
    completionRate,
    overdueCount,
    scheduledCount,
    completedThisWeek,
    workloadScore,
    busiestDay,
    summary,
  };
}

function buildPlannerShareText({ tasks, analytics, calendarState }) {
  const today = tasks.filter(
    (task) => !task.completed && (!task.dueDate || isDueToday(task) || isOverdueTask(task))
  );
  const upcoming = tasks.filter((task) => !task.completed && isFutureTask(task)).slice(0, 5);
  const eventPreview = calendarState.importedEvents.slice(0, 3);

  return [
    "Daily Planner summary",
    "",
    `Completion rate: ${analytics.completionRate}`,
    `Overdue tasks: ${analytics.overdueCount}`,
    `Completed this week: ${analytics.completedThisWeek}`,
    "",
    "Today",
    ...today.slice(0, 5).map((task) => `- ${task.title}`),
    "",
    "Upcoming",
    ...upcoming.map((task) => `- ${task.title}`),
    "",
    "Calendar preview",
    ...eventPreview.map(
      (event) => `- ${event.title} at ${new Date(event.startDate).toLocaleString()}`
    ),
  ]
    .filter((line, index, list) => !(line === "" && list[index - 1] === ""))
    .join("\n");
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  loadingTitle: {
    fontSize: 28,
    fontFamily: "serif",
    fontWeight: "700",
  },
  loadingCopy: {
    marginTop: 8,
    fontSize: 16,
    textAlign: "center",
  },
  scrollContent: {
    padding: 20,
    paddingBottom: Platform.OS === "android" ? 176 : 120,
    gap: 18,
  },
  hero: {
    borderRadius: 28,
    borderWidth: 1,
    padding: 24,
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: {
      width: 0,
      height: 12,
    },
    elevation: 4,
  },
  heroEyebrow: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 1.4,
    textTransform: "uppercase",
  },
  heroTitle: {
    marginTop: 8,
    fontSize: 38,
    fontFamily: "serif",
    fontWeight: "700",
  },
  heroCopy: {
    marginTop: 6,
    fontSize: 16,
  },
  statsRow: {
    flexDirection: "row",
    marginTop: 18,
    gap: 12,
  },
  statCard: {
    flex: 1,
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 16,
    paddingHorizontal: 14,
  },
  statValue: {
    fontSize: 26,
    fontWeight: "800",
  },
  statLabel: {
    marginTop: 6,
    fontSize: 13,
    fontWeight: "600",
  },
  tabs: {
    flexDirection: "row",
    borderRadius: 24,
    borderWidth: 1,
    padding: 6,
    gap: 6,
  },
  tabButton: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "transparent",
    paddingVertical: 12,
    alignItems: "center",
  },
  tabLabel: {
    fontSize: 14,
    fontWeight: "700",
  },
  panel: {
    borderRadius: 28,
    borderWidth: 1,
    padding: 22,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: {
      width: 0,
      height: 10,
    },
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 30,
    fontFamily: "serif",
    fontWeight: "700",
  },
  sectionCopy: {
    marginTop: 6,
    fontSize: 15,
    lineHeight: 22,
  },
  taskList: {
    marginTop: 18,
    gap: 12,
  },
  emptyState: {
    marginTop: 18,
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  emptyCopy: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 20,
  },
  fab: {
    position: "absolute",
    right: 20,
    bottom: Platform.OS === "android" ? 88 : 28,
    borderRadius: 999,
    paddingHorizontal: 22,
    paddingVertical: 16,
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: {
      width: 0,
      height: 10,
    },
    elevation: 5,
  },
  fabLabel: {
    color: "#fffaf0",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  settingsLabel: {
    marginTop: 20,
    fontSize: 18,
    fontWeight: "700",
  },
  themeRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  settingsInput: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 14,
  },
  settingsTextarea: {
    marginTop: 12,
    minHeight: 108,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 14,
    textAlignVertical: "top",
  },
  themeButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: "center",
  },
  themeButtonLabel: {
    fontSize: 14,
    fontWeight: "700",
  },
  completedPanel: {
    marginTop: 22,
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
  },
  calendarActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
    marginBottom: 12,
  },
  calendarEventCard: {
    marginTop: 10,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  eventTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  eventMeta: {
    marginTop: 4,
    fontSize: 13,
  },
  analyticsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 12,
    marginBottom: 12,
  },
  analyticsCard: {
    width: "48%",
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  analyticsValue: {
    fontSize: 22,
    fontWeight: "800",
  },
  analyticsLabel: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: "700",
  },
  analyticsCopy: {
    fontSize: 14,
    lineHeight: 21,
  },
  chatResultCard: {
    marginTop: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  chatResultText: {
    fontSize: 14,
    lineHeight: 22,
  },
  completedItem: {
    marginTop: 8,
    fontSize: 14,
  },
  clearButton: {
    marginTop: 18,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 15,
    alignItems: "center",
  },
  clearButtonLabel: {
    fontSize: 14,
    fontWeight: "800",
  },
});

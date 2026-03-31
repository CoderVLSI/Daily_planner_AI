import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";

import { formatTaskDate } from "../lib/date";

const RECURRENCE_OPTIONS = [
  { label: "None", value: "none" },
  { label: "Daily", value: "daily" },
  { label: "Weekly", value: "weekly" },
  { label: "Monthly", value: "monthly" },
];

const DURATION_OPTIONS = [15, 30, 60];

export function TaskEditorModal({
  visible,
  draft,
  setDraft,
  onClose,
  onSave,
  onSmartAdd,
  onBulkImport,
  onImportImage,
  onSpeakDraft,
  onApplyScheduleSuggestion,
  onVoiceToggle,
  scheduleSuggestion,
  smartAddState,
  voiceState,
  theme,
}) {
  const [pickerMode, setPickerMode] = useState(null);

  const pickerDate = draft.dueDate ? new Date(draft.dueDate) : new Date();

  const updateDueDate = (_, selectedDate) => {
    const activeMode = pickerMode;

    if (Platform.OS !== "ios") {
      setPickerMode(null);
    }

    if (!selectedDate) {
      return;
    }

    const base = draft.dueDate ? new Date(draft.dueDate) : new Date();

    if (activeMode === "date") {
      base.setFullYear(
        selectedDate.getFullYear(),
        selectedDate.getMonth(),
        selectedDate.getDate()
      );
    }

    if (activeMode === "time") {
      base.setHours(selectedDate.getHours(), selectedDate.getMinutes(), 0, 0);
    }

    setDraft((current) => ({
      ...current,
      dueDate: base.toISOString(),
    }));
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <KeyboardAvoidingView
        style={[styles.flex, { backgroundColor: theme.background }]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.panel,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={[styles.eyebrow, { color: theme.accent }]}>
              {draft.id ? "Edit task" : "New task"}
            </Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Write it once, shape it fast
            </Text>
            <Text style={[styles.copy, { color: theme.textSecondary }]}>
              Smart add understands prompts like “Plan sprint review tomorrow at 4pm weekly”.
            </Text>

            <TextInput
              value={draft.title}
              onChangeText={(value) =>
                setDraft((current) => ({
                  ...current,
                  title: value,
                }))
              }
              placeholder="Task title or natural-language capture"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
            />

            <TextInput
              value={draft.description}
              onChangeText={(value) =>
                setDraft((current) => ({
                  ...current,
                  description: value,
                }))
              }
              multiline
              placeholder="Description, checklist items, or context"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.textarea,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
            />

            <Text style={[styles.sectionLabel, { color: theme.textPrimary }]}>Duration</Text>
            <View style={styles.recurrenceRow}>
              {DURATION_OPTIONS.map((minutes) => {
                const active = (draft.durationMinutes ?? 30) === minutes;
                return (
                  <Pressable
                    key={minutes}
                    onPress={() =>
                      setDraft((current) => ({
                        ...current,
                        durationMinutes: minutes,
                      }))
                    }
                    style={[
                      styles.recurrenceButton,
                      {
                        backgroundColor: active ? theme.tabActive : theme.card,
                        borderColor: active ? theme.borderStrong : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.recurrenceLabel,
                        { color: active ? theme.textPrimary : theme.textMuted },
                      ]}
                    >
                      {minutes} min
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.smartRow}>
              <Pressable
                onPress={onSmartAdd}
                disabled={smartAddState?.loading}
                style={[
                  styles.secondaryButton,
                  {
                    backgroundColor: smartAddState?.loading ? theme.card : theme.tabActive,
                    borderColor: smartAddState?.loading ? theme.border : theme.borderStrong,
                  },
                ]}
              >
                <Text style={[styles.secondaryLabel, { color: theme.textPrimary }]}>
                  {smartAddState?.loading ? "Parsing..." : "Smart add"}
                </Text>
              </Pressable>

              <Pressable
                onPress={onImportImage}
                disabled={smartAddState?.loading}
                style={[
                  styles.secondaryButton,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.secondaryLabel, { color: theme.textPrimary }]}>
                  Import image
                </Text>
              </Pressable>

              <Pressable
                onPress={onVoiceToggle}
                style={[
                  styles.secondaryButton,
                  {
                    backgroundColor: voiceState?.listening ? theme.accent : theme.card,
                    borderColor: voiceState?.listening ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.secondaryLabel,
                    { color: voiceState?.listening ? "#fffaf0" : theme.textPrimary },
                  ]}
                >
                  {voiceState?.listening ? "Stop voice" : "Voice input"}
                </Text>
              </Pressable>

              <Pressable
                onPress={onSpeakDraft}
                style={[
                  styles.voiceStub,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.voiceStubLabel, { color: theme.textMuted }]}>
                  Read aloud
                </Text>
              </Pressable>
            </View>

            <Text
              style={[
                styles.smartAddHint,
                {
                  color:
                    smartAddState?.source === "gemini" ? theme.accent : theme.textMuted,
                },
              ]}
            >
              {smartAddState?.message}
            </Text>

            <Text
              style={[
                styles.smartAddHint,
                {
                  color:
                    voiceState?.source === "success"
                      ? theme.accent
                      : voiceState?.source === "error"
                        ? theme.dangerText
                        : theme.textMuted,
                },
              ]}
            >
              {voiceState?.message}
            </Text>

            {scheduleSuggestion ? (
              <View
                style={[
                  styles.schedulePanel,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.sectionLabel, { color: theme.textPrimary }]}>
                  Smart schedule
                </Text>
                <Text style={[styles.scheduleText, { color: theme.textSecondary }]}>
                  {new Date(scheduleSuggestion.suggestedDate).toLocaleString()}
                </Text>
                <Text style={[styles.smartAddHint, { color: theme.textMuted }]}>
                  {scheduleSuggestion.reason}
                </Text>
                <Pressable
                  onPress={onApplyScheduleSuggestion}
                  style={[
                    styles.secondaryButton,
                    {
                      marginTop: 12,
                      backgroundColor: theme.tabActive,
                      borderColor: theme.borderStrong,
                    },
                  ]}
                >
                  <Text style={[styles.secondaryLabel, { color: theme.textPrimary }]}>
                    Use suggestion
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <View
              style={[
                styles.schedulePanel,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.sectionLabel, { color: theme.textPrimary }]}>Schedule</Text>
              <Text style={[styles.scheduleText, { color: theme.textSecondary }]}>
                {formatTaskDate(draft.dueDate)}
              </Text>

              <View style={styles.scheduleActions}>
                <Pressable
                  onPress={() => setPickerMode("date")}
                  style={[
                    styles.secondaryButton,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={[styles.secondaryLabel, { color: theme.textPrimary }]}>
                    Pick date
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setPickerMode("time")}
                  style={[
                    styles.secondaryButton,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={[styles.secondaryLabel, { color: theme.textPrimary }]}>
                    Pick time
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() =>
                    setDraft((current) => ({
                      ...current,
                      dueDate: null,
                    }))
                  }
                  style={[
                    styles.secondaryButton,
                    {
                      backgroundColor: theme.dangerSoft,
                      borderColor: theme.dangerBorder,
                    },
                  ]}
                >
                  <Text style={[styles.secondaryLabel, { color: theme.dangerText }]}>
                    Clear
                  </Text>
                </Pressable>
              </View>
            </View>

            <Text style={[styles.sectionLabel, { color: theme.textPrimary }]}>Repeat</Text>
            <View style={styles.recurrenceRow}>
              {RECURRENCE_OPTIONS.map((option) => {
                const active = draft.recurrence === option.value;
                return (
                  <Pressable
                    key={option.value}
                    onPress={() =>
                      setDraft((current) => ({
                        ...current,
                        recurrence: option.value,
                      }))
                    }
                    style={[
                      styles.recurrenceButton,
                      {
                        backgroundColor: active ? theme.tabActive : theme.card,
                        borderColor: active ? theme.borderStrong : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.recurrenceLabel,
                        { color: active ? theme.textPrimary : theme.textMuted },
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.footer}>
              <Pressable
                onPress={onBulkImport}
                style={[
                  styles.footerButton,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.footerLabel, { color: theme.textPrimary }]}>
                  Import lines
                </Text>
              </Pressable>
              <Pressable
                onPress={onClose}
                style={[
                  styles.footerButton,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.footerLabel, { color: theme.textPrimary }]}>Cancel</Text>
              </Pressable>

              <Pressable
                onPress={onSave}
                style={[
                  styles.footerButton,
                  {
                    backgroundColor: theme.accent,
                    borderColor: theme.accent,
                  },
                ]}
              >
                <Text style={[styles.footerLabel, { color: "#fffaf0" }]}>Save task</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>

        {pickerMode ? (
          <DateTimePicker
            mode={pickerMode}
            value={pickerDate}
            display={Platform.OS === "ios" ? "spinner" : "default"}
            onChange={updateDueDate}
          />
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
  },
  panel: {
    borderRadius: 28,
    borderWidth: 1,
    padding: 22,
  },
  eyebrow: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 1.4,
    textTransform: "uppercase",
  },
  title: {
    marginTop: 8,
    fontSize: 34,
    fontFamily: "serif",
    fontWeight: "700",
  },
  copy: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
  },
  input: {
    marginTop: 18,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 15,
    fontSize: 16,
  },
  textarea: {
    marginTop: 12,
    minHeight: 120,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    textAlignVertical: "top",
  },
  smartRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 14,
  },
  secondaryButton: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryLabel: {
    fontSize: 13,
    fontWeight: "800",
  },
  voiceStub: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  voiceStubLabel: {
    fontSize: 13,
    fontWeight: "600",
  },
  smartAddHint: {
    marginTop: 12,
    fontSize: 13,
    lineHeight: 19,
  },
  schedulePanel: {
    marginTop: 20,
    borderWidth: 1,
    borderRadius: 22,
    padding: 16,
  },
  sectionLabel: {
    marginTop: 18,
    fontSize: 17,
    fontWeight: "800",
  },
  scheduleText: {
    marginTop: 8,
    fontSize: 15,
  },
  scheduleActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 14,
  },
  recurrenceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 12,
  },
  recurrenceButton: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  recurrenceLabel: {
    fontSize: 13,
    fontWeight: "800",
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    marginTop: 24,
  },
  footerButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: "center",
  },
  footerLabel: {
    fontSize: 15,
    fontWeight: "800",
  },
});

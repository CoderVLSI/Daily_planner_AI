import React from "react";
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

export function BackupRestoreModal({
  visible,
  value,
  onChange,
  onClose,
  onImport,
  theme,
}) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <KeyboardAvoidingView
        style={[styles.flex, { backgroundColor: theme.background }]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View
            style={[
              styles.panel,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={[styles.eyebrow, { color: theme.accent }]}>Backup restore</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Paste planner backup JSON
            </Text>
            <Text style={[styles.copy, { color: theme.textSecondary }]}>
              Import will replace local tasks and theme settings with the pasted backup.
            </Text>

            <TextInput
              value={value}
              onChangeText={onChange}
              multiline
              placeholder='{"tasks":[...],"settings":{"themePreference":"system"}}'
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

            <View style={styles.footer}>
              <Pressable
                onPress={onClose}
                style={[
                  styles.button,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.buttonLabel, { color: theme.textPrimary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={onImport}
                style={[
                  styles.button,
                  {
                    backgroundColor: theme.accent,
                    borderColor: theme.accent,
                  },
                ]}
              >
                <Text style={[styles.buttonLabel, { color: "#fffaf0" }]}>Import backup</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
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
    fontSize: 32,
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
    minHeight: 280,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 14,
    textAlignVertical: "top",
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    marginTop: 20,
  },
  button: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: "center",
  },
  buttonLabel: {
    fontSize: 15,
    fontWeight: "800",
  },
});

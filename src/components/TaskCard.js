import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { formatTaskDate, isOverdueTask } from "../lib/date";

export function TaskCard({
  task,
  theme,
  conflictCount = 0,
  onEdit,
  onDelete,
  onSpeak,
  onToggle,
}) {
  const overdue = isOverdueTask(task);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.card,
          borderColor: overdue ? theme.dangerBorder : theme.border,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>{task.title}</Text>
          <Text style={[styles.meta, { color: overdue ? theme.dangerText : theme.textMuted }]}>
            {formatTaskDate(task.dueDate)}
          </Text>
        </View>

        <View style={styles.badges}>
          {task.calendarEventId ? (
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.badgeLabel, { color: theme.textMuted }]}>synced</Text>
            </View>
          ) : null}

          {conflictCount ? (
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: theme.dangerSoft,
                  borderColor: theme.dangerBorder,
                },
              ]}
            >
              <Text style={[styles.badgeLabel, { color: theme.dangerText }]}>
                {conflictCount} conflict{conflictCount === 1 ? "" : "s"}
              </Text>
            </View>
          ) : null}

          {task.recurrence !== "none" ? (
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: theme.tabActive,
                  borderColor: theme.borderStrong,
                },
              ]}
            >
              <Text style={[styles.badgeLabel, { color: theme.textPrimary }]}>
                {task.recurrence}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {task.description ? (
        <Text style={[styles.description, { color: theme.textSecondary }]}>
          {task.description}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <ActionButton
          label={task.recurrence !== "none" ? "Done + Next" : task.completed ? "Undo" : "Done"}
          onPress={onToggle}
          theme={theme}
          tone="accent"
        />
        <ActionButton label="Read" onPress={onSpeak} theme={theme} />
        <ActionButton label="Edit" onPress={onEdit} theme={theme} />
        <ActionButton label="Delete" onPress={onDelete} theme={theme} tone="danger" />
      </View>
    </View>
  );
}

function ActionButton({ label, onPress, theme, tone = "neutral" }) {
  const tones = {
    neutral: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      color: theme.textPrimary,
    },
    accent: {
      backgroundColor: theme.tabActive,
      borderColor: theme.borderStrong,
      color: theme.textPrimary,
    },
    danger: {
      backgroundColor: theme.dangerSoft,
      borderColor: theme.dangerBorder,
      color: theme.dangerText,
    },
  };

  const palette = tones[tone];

  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.actionButton,
        {
          backgroundColor: palette.backgroundColor,
          borderColor: palette.borderColor,
        },
      ]}
    >
      <Text style={[styles.actionLabel, { color: palette.color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  titleBlock: {
    flex: 1,
    gap: 5,
  },
  title: {
    fontSize: 19,
    fontWeight: "800",
  },
  meta: {
    fontSize: 13,
    fontWeight: "600",
  },
  badge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  badges: {
    alignItems: "flex-end",
    gap: 6,
  },
  badgeLabel: {
    fontSize: 12,
    fontWeight: "800",
    textTransform: "capitalize",
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
  },
  actions: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  actionButton: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  actionLabel: {
    fontSize: 13,
    fontWeight: "800",
  },
});

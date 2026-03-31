import { Platform } from "react-native";
import * as Calendar from "expo-calendar";

const PLANNER_CALENDAR_TITLE = "Daily Planner";
const DEFAULT_EVENT_MINUTES = 30;
const LOOKAHEAD_DAYS = 7;

export async function syncTasksWithDeviceCalendar(tasks) {
  await ensureCalendarAccess();

  const calendarId = await getOrCreatePlannerCalendarId();
  const syncedTasks = [];

  for (const task of tasks) {
    if (!task.dueDate || task.completed) {
      if (task.calendarEventId) {
        await safelyDeleteEvent(task.calendarEventId);
      }

      syncedTasks.push({
        ...task,
        calendarEventId: null,
      });
      continue;
    }

    const eventPayload = buildEventPayload(task);
    let calendarEventId = task.calendarEventId ?? null;

    try {
      if (calendarEventId) {
        await Calendar.updateEventAsync(calendarEventId, eventPayload);
      } else {
        calendarEventId = await Calendar.createEventAsync(calendarId, eventPayload);
      }
    } catch (error) {
      calendarEventId = await Calendar.createEventAsync(calendarId, eventPayload);
    }

    syncedTasks.push({
      ...task,
      calendarEventId,
    });
  }

  return {
    tasks: syncedTasks,
    plannerCalendarId: calendarId,
    syncedAt: new Date().toISOString(),
    message: "Tasks synced to your device calendar.",
  };
}

export async function loadCalendarSnapshot(plannerCalendarId = null) {
  await ensureCalendarAccess();

  const eventCalendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const plannerId = plannerCalendarId ?? findPlannerCalendar(eventCalendars)?.id ?? null;

  const start = new Date();
  const end = new Date();
  end.setDate(end.getDate() + LOOKAHEAD_DAYS);

  const visibleCalendarIds = eventCalendars
    .filter((calendar) => calendar.allowsModifications || calendar.source?.name || calendar.title)
    .map((calendar) => calendar.id);

  if (!visibleCalendarIds.length) {
    return {
      plannerCalendarId: plannerId,
      importedEvents: [],
      conflictsByTaskId: {},
      message: "No visible calendars were found on this device.",
    };
  }

  const events = await Calendar.getEventsAsync(visibleCalendarIds, start, end);
  const importedEvents = events
    .filter((event) => event.id && event.calendarId !== plannerId)
    .map((event) => ({
      id: event.id,
      title: event.title || "Untitled event",
      startDate: event.startDate,
      endDate: event.endDate,
      location: event.location || "",
      calendarId: event.calendarId,
      notes: event.notes || "",
      allDay: Boolean(event.allDay),
    }))
    .sort((left, right) => {
      const leftTime = new Date(left.startDate).getTime();
      const rightTime = new Date(right.startDate).getTime();
      return leftTime - rightTime;
    });

  return {
    plannerCalendarId: plannerId,
    importedEvents,
    message: importedEvents.length
      ? `Loaded ${importedEvents.length} upcoming calendar events.`
      : "No upcoming events were found in the next 7 days.",
  };
}

export function buildConflictMap(tasks, importedEvents) {
  const conflictsByTaskId = {};

  tasks.forEach((task) => {
    if (!task.dueDate || task.completed) {
      return;
    }

    const taskStart = new Date(task.dueDate);
    const taskEnd = new Date(taskStart.getTime() + DEFAULT_EVENT_MINUTES * 60 * 1000);

    const conflicts = importedEvents.filter((event) => {
      const eventStart = new Date(event.startDate);
      const eventEnd = event.endDate
        ? new Date(event.endDate)
        : new Date(eventStart.getTime() + DEFAULT_EVENT_MINUTES * 60 * 1000);

      return taskStart < eventEnd && taskEnd > eventStart;
    });

    if (conflicts.length) {
      conflictsByTaskId[task.id] = conflicts;
    }
  });

  return conflictsByTaskId;
}

export function summarizeCalendarSnapshot(importedEvents, conflictsByTaskId) {
  const conflictCount = Object.values(conflictsByTaskId).reduce(
    (total, entries) => total + entries.length,
    0
  );

  if (!importedEvents.length) {
    return "No outside events were found in the next 7 days.";
  }

  if (!conflictCount) {
    return `Loaded ${importedEvents.length} events and found no direct conflicts.`;
  }

  return `Loaded ${importedEvents.length} events and found ${conflictCount} scheduling conflicts.`;
}

export async function removeTaskCalendarEvent(calendarEventId) {
  if (!calendarEventId) {
    return;
  }

  await safelyDeleteEvent(calendarEventId);
}

async function ensureCalendarAccess() {
  const available = await Calendar.isAvailableAsync();
  if (!available) {
    throw new Error("Calendar access is unavailable on this device.");
  }

  const permissions = await Calendar.requestCalendarPermissionsAsync();
  if (!permissions.granted) {
    throw new Error("Calendar permission was not granted.");
  }
}

async function getOrCreatePlannerCalendarId() {
  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const existing = findPlannerCalendar(calendars);

  if (existing) {
    return existing.id;
  }

  if (Platform.OS === "ios") {
    const defaultCalendar = await Calendar.getDefaultCalendarAsync();
    return Calendar.createCalendarAsync({
      title: PLANNER_CALENDAR_TITLE,
      color: "#BA5A31",
      entityType: Calendar.EntityTypes.EVENT,
      sourceId: defaultCalendar.source.id,
      source: defaultCalendar.source,
      name: PLANNER_CALENDAR_TITLE,
      ownerAccount: defaultCalendar.source.name,
      accessLevel: Calendar.CalendarAccessLevel.OWNER,
    });
  }

  return Calendar.createCalendarAsync({
    title: PLANNER_CALENDAR_TITLE,
    color: "#BA5A31",
    entityType: Calendar.EntityTypes.EVENT,
    name: PLANNER_CALENDAR_TITLE,
    ownerAccount: "personal",
    accessLevel: Calendar.CalendarAccessLevel.OWNER,
    source: {
      isLocalAccount: true,
      name: PLANNER_CALENDAR_TITLE,
      type: Calendar.SourceType.LOCAL,
    },
  });
}

function buildEventPayload(task) {
  const startDate = new Date(task.dueDate);
  const endDate = new Date(startDate.getTime() + DEFAULT_EVENT_MINUTES * 60 * 1000);

  return {
    title: task.title,
    notes: task.description || "Synced from Daily Planner",
    startDate,
    endDate,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    location: "Daily Planner",
    alarms: [{ relativeOffset: -15 }],
  };
}

function findPlannerCalendar(calendars) {
  return calendars.find((calendar) => calendar.title === PLANNER_CALENDAR_TITLE) ?? null;
}

async function safelyDeleteEvent(eventId) {
  try {
    await Calendar.deleteEventAsync(eventId);
  } catch (error) {
    // Ignore missing events from stale local state.
  }
}

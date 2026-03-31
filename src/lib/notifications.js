import * as Notifications from "expo-notifications";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

let configured = false;

export async function warmNotifications() {
  if (configured) {
    return;
  }

  if (Notifications.setNotificationChannelAsync) {
    await Notifications.setNotificationChannelAsync("planner-reminders", {
      name: "Planner reminders",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#BA5A31",
    });
  }

  configured = true;
}

export async function requestNotificationPermission() {
  await warmNotifications();

  const current = await Notifications.getPermissionsAsync();
  if (current.granted) {
    return true;
  }

  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

export async function syncTaskNotification(task, previousNotificationId) {
  await warmNotifications();

  if (previousNotificationId) {
    await cancelTaskNotification(previousNotificationId);
  }

  if (!task.dueDate || task.completed) {
    return {
      ...task,
      notificationId: null,
    };
  }

  const triggerDate = new Date(task.dueDate);
  if (triggerDate.getTime() <= Date.now()) {
    return {
      ...task,
      notificationId: null,
    };
  }

  const granted = await requestNotificationPermission();
  if (!granted) {
    return {
      ...task,
      notificationId: null,
    };
  }

  const notificationId = await Notifications.scheduleNotificationAsync({
    content: {
      title: task.title,
      body: task.description || "Your next planner item is ready.",
      sound: "default",
    },
    trigger: triggerDate,
  });

  return {
    ...task,
    notificationId,
  };
}

export async function cancelTaskNotification(notificationId) {
  if (!notificationId) {
    return;
  }

  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch (error) {
    // Ignore missing or stale ids from previous schedules.
  }
}

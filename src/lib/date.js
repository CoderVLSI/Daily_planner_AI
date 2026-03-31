export function startOfDay(value) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

export function endOfDay(value) {
  const date = new Date(value);
  date.setHours(23, 59, 59, 999);
  return date;
}

export function isSameDay(a, b) {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

export function formatLongDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date(value));
}

export function formatTaskDate(value) {
  if (!value) {
    return "No due date";
  }

  const date = new Date(value);
  const now = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);

  const timeLabel = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);

  if (isSameDay(date, now)) {
    return `Today at ${timeLabel}`;
  }

  if (isSameDay(date, tomorrow)) {
    return `Tomorrow at ${timeLabel}`;
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function isDueToday(task) {
  return Boolean(task.dueDate) && isSameDay(task.dueDate, new Date());
}

export function isOverdueTask(task) {
  if (!task.dueDate) {
    return false;
  }

  return new Date(task.dueDate).getTime() < Date.now() && !isDueToday(task);
}

export function isFutureTask(task) {
  if (!task.dueDate) {
    return false;
  }

  return new Date(task.dueDate).getTime() > endOfDay(new Date()).getTime();
}

export function sortTasks(tasks) {
  return [...tasks].sort((left, right) => {
    const leftTime = left.dueDate ? new Date(left.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
    const rightTime = right.dueDate
      ? new Date(right.dueDate).getTime()
      : Number.MAX_SAFE_INTEGER;

    if (left.completed !== right.completed) {
      return left.completed ? 1 : -1;
    }

    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }

    return left.title.localeCompare(right.title);
  });
}

export function advanceTaskToNextOccurrence(task) {
  if (!task.dueDate || task.recurrence === "none") {
    return {
      ...task,
      completed: false,
      updatedAt: new Date().toISOString(),
    };
  }

  const date = new Date(task.dueDate);

  if (task.recurrence === "daily") {
    date.setDate(date.getDate() + 1);
  }

  if (task.recurrence === "weekly") {
    date.setDate(date.getDate() + 7);
  }

  if (task.recurrence === "monthly") {
    date.setMonth(date.getMonth() + 1);
  }

  return {
    ...task,
    dueDate: date.toISOString(),
    completed: false,
    updatedAt: new Date().toISOString(),
  };
}

export function findScheduleSuggestion({
  draft,
  tasks,
  importedEvents,
}) {
  const durationMinutes = normalizeDuration(draft?.durationMinutes);
  const draftId = draft?.id ?? null;

  const blockedRanges = [
    ...tasks
      .filter((task) => task.id !== draftId && !task.completed && task.dueDate)
      .map((task) => ({
        start: new Date(task.dueDate),
        end: new Date(
          new Date(task.dueDate).getTime() + normalizeDuration(task.durationMinutes) * 60 * 1000
        ),
        source: "task",
        label: task.title,
      })),
    ...importedEvents.map((event) => ({
      start: new Date(event.startDate),
      end: event.endDate
        ? new Date(event.endDate)
        : new Date(new Date(event.startDate).getTime() + 30 * 60 * 1000),
      source: "calendar",
      label: event.title,
    })),
  ].sort((left, right) => left.start.getTime() - right.start.getTime());

  const currentDueDate = draft?.dueDate ? new Date(draft.dueDate) : null;
  const currentConflict = currentDueDate
    ? blockedRanges.find((range) =>
        currentDueDate < range.end &&
        new Date(currentDueDate.getTime() + durationMinutes * 60 * 1000) > range.start
      )
    : null;

  const now = roundToNextQuarterHour(new Date());
  let cursor = currentDueDate && currentDueDate > now ? currentDueDate : now;

  for (let step = 0; step < 96; step += 1) {
    const end = new Date(cursor.getTime() + durationMinutes * 60 * 1000);
    const conflict = blockedRanges.find((range) => cursor < range.end && end > range.start);

    if (!conflict) {
      return {
        suggestedDate: cursor.toISOString(),
        durationMinutes,
        reason: currentConflict
          ? `Suggested next free slot after ${currentConflict.label}.`
          : "Suggested next free slot in your planner.",
      };
    }

    cursor = roundToNextQuarterHour(conflict.end);
  }

  return null;
}

function roundToNextQuarterHour(date) {
  const rounded = new Date(date);
  rounded.setSeconds(0, 0);
  const minutes = rounded.getMinutes();
  const remainder = minutes % 15;

  if (remainder !== 0) {
    rounded.setMinutes(minutes + (15 - remainder));
  }

  return rounded;
}

function normalizeDuration(value) {
  const minutes = Number(value);
  if (!minutes || Number.isNaN(minutes)) {
    return 30;
  }

  return minutes;
}

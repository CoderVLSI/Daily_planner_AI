import { parseNaturalTaskInput } from "./smartTask";

export function parseWithLocalPlannerAi(input) {
  const parsed = parseNaturalTaskInput(input);

  return {
    ...parsed,
    source: "local",
    message: buildLocalMessage(parsed),
  };
}

function buildLocalMessage(parsed) {
  if (!parsed.title) {
    return "Local AI beta could not find a clear task yet. Try a short action like 'Call mom tomorrow 7pm'.";
  }

  if (parsed.dueDate && parsed.recurrence !== "none") {
    return "Local AI beta parsed this on-device with a due time and repeat pattern.";
  }

  if (parsed.dueDate) {
    return "Local AI beta parsed this on-device. If you want, add 'daily' or 'weekly' for a repeat rule.";
  }

  return "Local AI beta parsed this on-device. Add a time like 'tomorrow 4pm' if you want scheduling help.";
}

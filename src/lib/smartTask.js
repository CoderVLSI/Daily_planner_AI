const WEEKDAY_INDEX = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

export function parseNaturalTaskInput(input) {
  const original = input.trim();
  if (!original) {
    return {
      title: "",
      description: "",
      dueDate: null,
      recurrence: "none",
    };
  }

  let working = ` ${original.toLowerCase()} `;
  let recurrence = "none";

  const recurrenceMatchers = [
    { pattern: /\b(every day|daily)\b/g, value: "daily" },
    { pattern: /\b(every week|weekly)\b/g, value: "weekly" },
    { pattern: /\b(every month|monthly)\b/g, value: "monthly" },
  ];

  recurrenceMatchers.forEach((matcher) => {
    if (matcher.pattern.test(working)) {
      recurrence = matcher.value;
      working = working.replace(matcher.pattern, " ");
    }
  });

  let dueDate = null;
  let baseDate = null;

  if (/\btomorrow\b/.test(working)) {
    baseDate = new Date();
    baseDate.setDate(baseDate.getDate() + 1);
    working = working.replace(/\btomorrow\b/g, " ");
  } else if (/\btoday\b/.test(working)) {
    baseDate = new Date();
    working = working.replace(/\btoday\b/g, " ");
  } else if (/\btonight\b/.test(working)) {
    baseDate = new Date();
    baseDate.setHours(19, 0, 0, 0);
    working = working.replace(/\btonight\b/g, " ");
  } else {
    Object.entries(WEEKDAY_INDEX).forEach(([name, index]) => {
      const pattern = new RegExp(`\\b${name}\\b`, "g");
      if (pattern.test(working) && !baseDate) {
        baseDate = getNextWeekday(index);
        working = working.replace(pattern, " ");
      }
    });
  }

  const timeMatch = working.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
  if (timeMatch) {
    const hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2] ?? 0);
    const meridiem = timeMatch[3];

    if (!baseDate) {
      baseDate = new Date();
    }

    let normalizedHour = hour;
    if (meridiem === "pm" && hour < 12) {
      normalizedHour += 12;
    }
    if (meridiem === "am" && hour === 12) {
      normalizedHour = 0;
    }

    baseDate.setHours(normalizedHour, minute, 0, 0);

    if (baseDate.getTime() <= Date.now() && !/\btomorrow\b|\bnext\b/.test(original.toLowerCase())) {
      baseDate.setDate(baseDate.getDate() + 1);
    }

    working = working.replace(timeMatch[0], " ");
  }

  if (baseDate) {
    dueDate = baseDate.toISOString();
  }

  let cleaned = original;
  [
    /\bevery day\b/gi,
    /\bdaily\b/gi,
    /\bevery week\b/gi,
    /\bweekly\b/gi,
    /\bevery month\b/gi,
    /\bmonthly\b/gi,
    /\btomorrow\b/gi,
    /\btoday\b/gi,
    /\btonight\b/gi,
    /\b(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/gi,
    /\bsunday\b/gi,
    /\bmonday\b/gi,
    /\btuesday\b/gi,
    /\bwednesday\b/gi,
    /\bthursday\b/gi,
    /\bfriday\b/gi,
    /\bsaturday\b/gi,
  ].forEach((pattern) => {
    cleaned = cleaned.replace(pattern, " ");
  });

  cleaned = cleaned
    .replace(/\s+/g, " ")
    .replace(/\s+([,:-])/g, "$1")
    .replace(/^remind me to\s+/i, "")
    .trim();

  let title = cleaned;
  let description = "";

  if (cleaned.includes(":")) {
    const parts = cleaned.split(":");
    title = parts.shift()?.trim() ?? cleaned;
    description = parts.join(":").trim();
  } else if (cleaned.includes(" - ")) {
    const parts = cleaned.split(" - ");
    title = parts.shift()?.trim() ?? cleaned;
    description = parts.join(" - ").trim();
  }

  return {
    title: sentenceCase(title || original),
    description,
    dueDate,
    recurrence,
  };
}

function getNextWeekday(targetDay) {
  const date = new Date();
  const currentDay = date.getDay();
  let delta = targetDay - currentDay;

  if (delta <= 0) {
    delta += 7;
  }

  date.setDate(date.getDate() + delta);
  return date;
}

function sentenceCase(value) {
  if (!value) {
    return "";
  }

  return value.charAt(0).toUpperCase() + value.slice(1);
}

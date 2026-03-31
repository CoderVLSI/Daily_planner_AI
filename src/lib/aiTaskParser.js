import { getGeminiRuntimeConfig } from "./aiConfig";
import { parseNaturalTaskInput } from "./smartTask";

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    description: { type: "STRING" },
    dueDateIso: { type: "STRING" },
    recurrence: {
      type: "STRING",
      enum: ["none", "daily", "weekly", "monthly"],
    },
  },
  required: ["title", "description", "recurrence"],
};

export async function parseTaskInput(input) {
  const fallback = parseNaturalTaskInput(input);
  const { apiKey, model, source } = await getGeminiRuntimeConfig();

  if (!apiKey) {
    return {
      ...fallback,
      source: "fallback",
      message:
        "Using the on-device parser. Add a Gemini key in Settings or EXPO_PUBLIC_GEMINI_API_KEY to enable Gemini parsing.",
    };
  }

  try {
    const result = await parseWithGemini(input, { apiKey, model });
    return {
      title: result.title || fallback.title,
      description: result.description ?? fallback.description,
      dueDate: normalizeDueDate(result.dueDateIso) ?? fallback.dueDate,
      recurrence: normalizeRecurrence(result.recurrence) ?? fallback.recurrence,
      source: "gemini",
      message:
        source === "settings"
          ? `Parsed with ${model} from in-app AI settings.`
          : `Parsed with ${model}.`,
    };
  } catch (error) {
    return {
      ...fallback,
      source: "fallback",
      message: "Gemini was unavailable, so the local parser filled the task instead.",
    };
  }
}

async function parseWithGemini(input, { apiKey, model }) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: [
                  "Turn the following task capture into a planner task.",
                  "Return JSON only.",
                  "Rules:",
                  "- title should be concise and action-oriented.",
                  "- description should hold any extra context that does not belong in title.",
                  "- dueDateIso must be ISO 8601 in the user's local timezone when a date or time is clear, otherwise empty string.",
                  "- recurrence must be one of none, daily, weekly, monthly.",
                  `Input: ${input}`,
                ].join("\n"),
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`Gemini request failed with status ${response.status}`);
  }

  const data = await response.json();
  const text = extractText(data);

  if (!text) {
    throw new Error("Gemini returned no text.");
  }

  return JSON.parse(text);
}

function extractText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) {
    return "";
  }

  return parts
    .map((part) => part?.text ?? "")
    .join("")
    .trim();
}

function normalizeDueDate(value) {
  if (!value || typeof value !== "string") {
    return null;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toISOString();
}

function normalizeRecurrence(value) {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  if (["none", "daily", "weekly", "monthly"].includes(normalized)) {
    return normalized;
  }

  return null;
}

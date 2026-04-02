import { getGeminiRuntimeConfig } from "./aiConfig";
import { parseTaskWithDownloadedModel } from "./localLlamaEngine";
import { parseWithLocalPlannerAi } from "./localPlannerAi";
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

export async function parseTaskInput(input, options = {}) {
  const fallback = parseNaturalTaskInput(input);
  const local = parseWithLocalPlannerAi(input);
  const { apiKey, model, source } = await getGeminiRuntimeConfig();
  const aiMode = options.aiMode ?? "auto";
  const downloadedModel = options.downloadedModel ?? null;

  if (aiMode === "fallback") {
    return {
      ...fallback,
      source: "fallback",
      message: "Fallback mode is on. Smart Add is using only the built-in parser.",
    };
  }

  if (aiMode === "local") {
    if (downloadedModel?.uri) {
      try {
        const result = await parseTaskWithDownloadedModel(input, downloadedModel);
        return {
          title: result.title || local.title,
          description: result.description ?? local.description,
          dueDate: result.dueDate ?? local.dueDate,
          recurrence: result.recurrence ?? local.recurrence,
          source: result.source,
          message: result.message,
        };
      } catch (error) {
        return {
          ...local,
          source: "local",
          message: `Downloaded local model failed: ${error?.message || "unknown error"}. Local AI beta used the built-in on-device parser instead.`,
        };
      }
    }

    return local;
  }

  if (!apiKey) {
    return {
      ...(aiMode === "cloud" ? fallback : local),
      source: aiMode === "cloud" ? "fallback" : "local",
      message:
        aiMode === "cloud"
          ? "Cloud mode needs a Gemini key, so Smart Add fell back to the built-in parser."
          : local.message,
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
      ...(aiMode === "cloud" ? fallback : local),
      source: aiMode === "cloud" ? "fallback" : "local",
      message:
        aiMode === "cloud"
          ? "Gemini was unavailable, so the built-in parser filled the task instead."
          : "Gemini was unavailable, so Local AI beta handled the task on-device.",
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

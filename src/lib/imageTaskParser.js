import { getGeminiRuntimeConfig } from "./aiConfig";

export async function parseTasksFromImageAsset(asset) {
  const { apiKey, model } = await getGeminiRuntimeConfig();

  if (!apiKey) {
    throw new Error("Image import needs a Gemini key in Settings or EXPO_PUBLIC_GEMINI_API_KEY.");
  }

  if (!asset?.base64) {
    throw new Error("The selected image could not be read.");
  }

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
                inline_data: {
                  mime_type: asset.mimeType || "image/jpeg",
                  data: asset.base64,
                },
              },
              {
                text: [
                  "Read this note, screenshot, or planner image and extract actionable tasks.",
                  "Return JSON only.",
                  "Use the schema exactly.",
                  "Prefer a short task title and optional supporting description.",
                  "If a date or time is visible, return dueDateIso in ISO 8601 format, otherwise empty string.",
                ].join("\n"),
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              tasks: {
                type: "ARRAY",
                items: {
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
                },
              },
            },
            required: ["tasks"],
          },
        },
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`Image parsing failed with status ${response.status}.`);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((part) => part?.text ?? "").join("") ?? "";
  const parsed = JSON.parse(text);

  return (parsed.tasks || [])
    .filter((task) => task?.title)
    .map((task) => ({
      title: task.title.trim(),
      description: task.description?.trim() ?? "",
      dueDate: normalizeDueDate(task.dueDateIso),
      recurrence: normalizeRecurrence(task.recurrence),
    }));
}

function normalizeDueDate(value) {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizeRecurrence(value) {
  const normalized = String(value || "none").trim().toLowerCase();
  return ["none", "daily", "weekly", "monthly"].includes(normalized)
    ? normalized
    : "none";
}

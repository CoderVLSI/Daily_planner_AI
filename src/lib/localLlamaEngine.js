import { Platform } from "react-native";

const TASK_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: { type: "string" },
    description: { type: "string" },
    dueDateIso: { type: "string" },
    recurrence: {
      type: "string",
      enum: ["none", "daily", "weekly", "monthly"],
    },
  },
  required: ["title", "description", "recurrence"],
};

let cachedContext = null;
let cachedModelUri = null;

export async function parseTaskWithDownloadedModel(input, downloadedModel) {
  if (Platform.OS === "web") {
    throw new Error("Local model inference needs a native build.");
  }

  if (!downloadedModel?.uri) {
    throw new Error("No downloaded local model is ready yet.");
  }

  const context = await getContext(downloadedModel.uri);
  const result = await context.completion({
    messages: [
      {
        role: "system",
        content: [
          "You convert short planner requests into a structured task.",
          "Return concise JSON only.",
          "Keep title short and action-oriented.",
          "Put extra detail into description.",
          "If no date is clear, use an empty dueDateIso string.",
          "recurrence must be one of none, daily, weekly, monthly.",
        ].join("\n"),
      },
      {
        role: "user",
        content: input,
      },
    ],
    n_predict: 120,
    temperature: 0.1,
    response_format: {
      type: "json_schema",
      json_schema: {
        strict: true,
        schema: TASK_RESPONSE_SCHEMA,
      },
    },
  });

  const payload = JSON.parse(result.text || "{}");
  return {
    title: String(payload.title || "").trim(),
    description: String(payload.description || "").trim(),
    dueDate: normalizeDueDate(payload.dueDateIso),
    recurrence: normalizeRecurrence(payload.recurrence),
    source: "local-model",
    message: `Parsed with downloaded ${downloadedModel.label}.`,
  };
}

export async function chatWithDownloadedModel(input, downloadedModel) {
  if (Platform.OS === "web") {
    throw new Error("Local model chat needs a native build.");
  }

  if (!downloadedModel?.uri) {
    throw new Error("No downloaded local model is ready yet.");
  }

  const context = await getContext(downloadedModel.uri);
  const result = await context.completion({
    messages: [
      {
        role: "system",
        content: [
          "You are a concise planner assistant inside a daily planner app.",
          "Reply in 1 to 3 short sentences.",
          "Be practical and specific.",
        ].join("\n"),
      },
      {
        role: "user",
        content: input,
      },
    ],
    n_predict: 160,
    temperature: 0.2,
  });

  return {
    text: String(result?.text || "").trim(),
  };
}

export async function releaseLocalModelContext() {
  if (cachedContext?.release) {
    await cachedContext.release();
  }
  cachedContext = null;
  cachedModelUri = null;
}

async function getContext(modelUri) {
  if (cachedContext && cachedModelUri === modelUri) {
    return cachedContext;
  }

  if (cachedContext?.release) {
    await cachedContext.release();
  }

  const { initLlama } = require("llama.rn");
  cachedContext = await initLlama({
    model: modelUri,
    n_ctx: 1024,
    n_gpu_layers: 0,
    use_mlock: false,
  });
  cachedModelUri = modelUri;
  return cachedContext;
}

function normalizeDueDate(value) {
  if (!value || typeof value !== "string") {
    return null;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function normalizeRecurrence(value) {
  const normalized = String(value || "none").trim().toLowerCase();
  return ["none", "daily", "weekly", "monthly"].includes(normalized)
    ? normalized
    : "none";
}

import * as Speech from "expo-speech";

export function speakTaskSummary(task) {
  const summary = [
    task.title,
    task.description,
    task.dueDate ? `Due ${new Date(task.dueDate).toLocaleString()}` : "No due date set",
    task.recurrence && task.recurrence !== "none"
      ? `Repeats ${task.recurrence}`
      : null,
  ]
    .filter(Boolean)
    .join(". ");

  Speech.stop();
  Speech.speak(summary, {
    language: "en-US",
    pitch: 1,
    rate: 0.95,
  });
}

export function stopSpeaking() {
  Speech.stop();
}

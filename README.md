# Daily Planner React Native Rebuild

This repo now includes a full Expo/React Native rebuild of the planner app in the project root.

## What is implemented

- Local task storage with `AsyncStorage`
- Today, Upcoming, and Settings tabs
- Create, edit, delete, and complete task flows
- Due date and time picking
- Recurring task support for daily, weekly, and monthly tasks
- Local notification scheduling for upcoming tasks
- Theme preference persistence
- Smart Add parsing for natural-language task input
- Gemini-backed Smart Add when `EXPO_PUBLIC_GEMINI_API_KEY` is configured
- In-app Gemini key and model settings for runtime configuration
- Voice task capture in a development build with `expo-speech-recognition`
- Read-aloud task summaries with `expo-speech`
- A lightweight productivity dashboard in Settings
- Device calendar sync, event import, and task conflict detection
- Smart schedule suggestions based on planner tasks and imported calendar events
- Bulk note import that turns pasted lines into multiple tasks
- Shareable planner summaries for lightweight collaboration
- Image import that can turn screenshots or notes into tasks with Gemini
- Backup export and paste-to-restore for local planner recovery

## Run it

```bash
npm install
npm run start
```

To enable Gemini parsing, create a `.env` file from `.env.example` and add your API key:

```bash
EXPO_PUBLIC_GEMINI_API_KEY=your_gemini_api_key_here
EXPO_PUBLIC_GEMINI_MODEL=gemini-2.0-flash-001
```

Gemini is used for:

- Smart Add
- Image-based task import from screenshots or notes

You can also add or override the Gemini key inside the app from the Settings tab. On mobile it is stored with `expo-secure-store`; on web it falls back to local browser storage.

If Expo prints a React Native DevTools permission error on this Windows machine, use:

```bash
npm run start:headless
```

## Voice Input

Voice input uses native speech recognition, so it needs a development build instead of Expo Go.

```bash
npm run android
```

or

```bash
npm run ios
```

## Calendar Sync

Calendar sync uses `expo-calendar` and the Settings screen can:

- sync scheduled tasks into a dedicated "Daily Planner" device calendar
- load upcoming events from other calendars
- flag task conflicts against those events

If you change calendar permission text in `app.json`, rebuild the native app so the new permission message is included.

## Image Import And Backup

- Use `Import image` in the editor to pick a screenshot or note image and extract tasks.
- Use `Export backup` in Settings to share a JSON backup.
- Use `Restore backup` in Settings to paste a backup JSON and rebuild tasks on the current device.

## Verify it

```bash
npm run check
```

## EAS Android Build

For a testable APK:

```bash
npm run build:apk
```

For a Play Store bundle:

```bash
npm run build:aab
```

If this is your first EAS build on this machine, run `eas login` first. The Android package is currently `com.example.dailyplanner`, so change that in [app.json](/Users/SIDDU/Downloads/Daily-Planner-feature-daily-planner-app/app.json) before publishing to the Play Store.

## Notes

- The original Android/Kotlin source is still in the repo as reference while the React Native rebuild becomes the main app.
- `npm run check` exports an Android bundle to `.expo-export-check` without Hermes bytecode so it can run cleanly in this workspace sandbox.

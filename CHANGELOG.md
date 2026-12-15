# Changelog

## 1.0.0 (unreleased)

First public release.

- Start a pomodoro from any task's `!` menu, from today's scheduled tasks in the sidebar, or via `Ctrl/Cmd-O`.
- Confirm when time is up ("Pomodoro done ✓", "Task done too ✓", "+5 min"). Pomodoros not confirmed within the confirmation window are logged as unripe (`🫑 … unconfirmed`) at the time they ended and don't count.
- Short and long breaks, pause and resume, and "✓ Task done" to finish early.
- "🫑 Not focused" marks a pomodoro as unripe: it's logged with 🫑, doesn't count, and starts no break.
- Logs one line per pomodoro under `## Pomodoro Log` in the Daily Jot for the day it ended, creating the Daily Jot if it doesn't exist yet.
- Per-task pomodoro counts, with a hint to split a task once it reaches many pomodoros.
- Floating always-on-top timer (picture-in-picture).
- Syncs timer state across devices, with the newest save winning.
- Stale alerts only act on their own pomodoro: answering an alert after its pomodoro was discarded or replaced does nothing.
- If checking a task off fails, AmplePomo tells you, still counts the pomodoro, and leaves the task open and current.
- Counts for tasks finished, dismissed, or deleted outside the plugin are cleared once a day.
- Renamed the "Pack window minutes" setting to "Confirmation window minutes". The old name still works as a fallback when the new setting is blank or invalid.
- "Pomodoros before …" settings that would round to 0 are treated as 1; values that aren't positive numbers, or are over 1440, fall back to defaults.
- Logged minutes reflect the time actually worked, rounded to the nearest minute (at least 1): "+5 min" extensions count, while pauses and waiting for confirmation don't. Each pomodoro is logged in the Daily Jot for the day it ended.
- Each log line ends with its pomodoro's ID, which AmplePomo checks before writing to help avoid duplicate entries (not guaranteed when two devices log the same pomodoro at the same moment). Unwritten lines are kept in the plugin's settings (up to 20) and retried at most once a minute.

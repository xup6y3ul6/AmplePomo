# Changelog

## 1.0.0 (unreleased)

First public release.

- Start a pomodoro from any task's `!` menu, from today's scheduled tasks in the sidebar, or from `Ctrl/Cmd-O`.
- Confirm when time's up ("Pomodoro done ✓", "Task done too ✓", "+5 min"). Pomodoros that aren't confirmed within the confirmation window are logged as unripe (🫑 … unconfirmed) at the time they ended, and don't count.
- Short and long breaks, pause and resume, "✓ Task done" to finish early.
- "🫑 Not focused" marks a pomodoro as unripe: it's logged with 🫑, doesn't count, and no break follows.
- One log line per pomodoro under `## Pomodoro Log` in today's Daily Jot. If today's Daily Jot doesn't exist yet, it's created.
- Pomodoro counts per task, and a hint to split a task once it has had many pomodoros.
- Floating always-on-top timer (picture-in-picture).
- The timer's state syncs between devices: the newest save wins.
- An alert left open only acts on its own pomodoro: answering it after that pomodoro was discarded or replaced does nothing.
- If a task can't be checked off, you're told, the pomodoro still counts, and the task stays open and current.
- Counts for tasks that were finished, dismissed or deleted outside the plugin are cleared once a day.
- The "Pack window minutes" setting is now "Confirmation window minutes". The old name still works.
- Setting values that would round to 0 are treated as 1.

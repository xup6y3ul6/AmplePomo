# AmplePomo

A task-linked Pomodoro timer for Amplenote. Start a pomodoro directly from any task. Finished pomodoros are logged to the Daily Jot for the day they ended, and the task's text is never changed.

- **Start from a task**: use any task's `!` menu, or pick one of today's scheduled tasks (from your task domains) in the sidebar.
- **Confirm when time's up**: a chime plays, and you press "Pomodoro done ✓" to count it or "+5 min" to keep going. If you don't confirm within the confirmation window, the pomodoro is logged as unripe 🫑 (unconfirmed) and doesn't count.
- **Finish early**: if you finish the task before time is up, press "✓ Task done". The pomodoro counts for the minutes actually worked, and the task is checked off.
- **Not focused 🫑**: if you weren't really focused, mark the pomodoro as unripe. It's logged with 🫑 so you can look back on it, but it doesn't count and no break follows.
- **Automatic breaks**: a 5-minute break starts after each counted pomodoro (never after an unripe 🫑 one), and every 4th counted pomodoro gets a 15-minute long break. When the break ends, the timer waits for you.
- **Log**: one line per pomodoro under `## Pomodoro Log` in the Daily Jot for the day it ended. AmplePomo also counts pomodoros per task and shows the count in the sidebar and floating timer.
- **Split hint**: when a task reaches 6 🍅 (about 2.5 hours), a reminder asks whether to split it into smaller tasks.
- **Floating timer**: an always-on-top mini window you can see from other apps.

> Works best on desktop and web, where the timer lives in the sidebar. Mobile has no sidebar: start pomodoros from a task's `!` menu or `Ctrl/Cmd-O`, and the timer updates whenever you navigate.

## Install

Once AmplePomo is listed in the [Amplenote Plugin Directory](https://www.amplenote.com/plugins), install it from there: search for "AmplePomo" and press "Install".

Until then, or to test a custom change, install it manually:

1. Create a new note in Amplenote (for example, "AmplePomo Plugin").
2. Paste this table:

   | | |
   |---|---|
   | name | AmplePomo |
   | icon | timer |
   | description | Pomodoro timer for your tasks: start from any task, confirm when time's up, and log every pomodoro to your Daily Jot. |
   | setting | Work minutes |
   | setting | Short break minutes |
   | setting | Long break minutes |
   | setting | Pomodoros before long break |
   | setting | Confirmation window minutes |
   | setting | Pomodoros before split hint |

3. Below the table, insert a code block and paste the entire contents of `plugin.js` into it.
4. In Amplenote, go to Account Settings → Plugins → "Add plugin" and select this note. The plugin reloads whenever you edit the code in the note.

## Usage

| To | Do this |
|---|---|
| Start from a task | Task's `!` menu → "🍅 Start Pomodoro" (works in any note) |
| Start from today's schedule | When the sidebar is idle, click a task under "Today's scheduled tasks", or use `Ctrl/Cmd-O` → "AmplePomo: Start a task from today" (also works on mobile) |
| Reopen the timer | `Ctrl/Cmd-O` → "AmplePomo: Open timer" |
| Confirm without the sidebar | `Ctrl/Cmd-O` → "AmplePomo: Confirm done ✓" |
| Mark as not focused | "🫑 Not focused" in the sidebar or the time's-up dialog, or `Ctrl/Cmd-O` → "AmplePomo: Not focused 🫑" |
| Discard the current pomodoro | "■ Discard" in the sidebar, or `Ctrl/Cmd-O` → "AmplePomo: Stop" |

"Today's scheduled tasks" lists unfinished tasks scheduled for today (those on your calendar), sorted by start time. It includes notes in your task domains; tasks in other notes won't be listed, though you can still start them from their `!` menu. The list refreshes every 5 minutes, or whenever you press ↻.

Sidebar buttons by phase:

| Phase | Buttons |
|---|---|
| 🍅 Focus | Pause / Resume, ✓ Task done, 🫑 Not focused, ■ Discard |
| ✋ Time's up | Pomodoro done ✓, Task done too ✓, +5 min (can be pressed repeatedly), 🫑 Not focused |
| ☕ Break | ▶ Continue task (ends the break and starts the next pomodoro), ⏭ End break |
| Ready | 🍅 One more (same task), plus today's scheduled tasks |

What the buttons do:

- **Pause**: freezes the countdown; "▶ Resume" picks up where it left off. Paused time isn't logged.
- **Discard**: ends the pomodoro without logging it or adding to the task's count. Use this if you started one by mistake.
- **🫑 Not focused**: use this if you weren't focused during the pomodoro. It's logged with 🫑 and the minutes worked, but it doesn't count toward today's 🍅, the task's count, or the long-break cycle, and no break follows. The timer returns to Ready with the same task, so "🍅 One more (same task)" lets you try again. Today's unripe pomodoros appear next to the 🍅 count in the sidebar, for example `Today 🍅 × 3 · 🫑 × 1`.
- **Pomodoro done ✓**: counts the pomodoro and leaves the task open for more pomodoros.
- **✓ Task done** / **Task done too ✓**: counts the pomodoro (with the minutes actually worked if cut short) and checks the task off in Amplenote.

### Several pomodoros per task

A task can take multiple pomodoros. The plugin tracks the count per task without changing its text:

- Focus: `Write report · #2`
- Break: `Just finished #2: Write report`
- Ready: `Last: Write report (2 done)`; press "🍅 One more (same task)" to continue. Today's scheduled task list also shows 🍅×2.

"Pomodoro done ✓" ends only the current pomodoro. "✓ Task done" checks the task off and clears its count. The split hint is based on this count.

### Floating timer

"⧉ Floating timer" in the sidebar opens an always-on-top mini window (using browser picture-in-picture) so you can see the countdown from other apps. It flashes when time is up.

- The window only displays the browser's built-in media buttons on hover. Because the sidebar runs inside an iframe, custom picture-in-picture controls are blocked by the browser, so the plugin can't add its own buttons:
- Focus: the middle ⏯ button pauses and resumes.
- Time's up: the middle ⏯ or right ▷| button triggers "Pomodoro done ✓"; the left |◁ button adds "+5 min". The bottom of the window shows these shortcuts too.
- Break (or Ready after a break): the middle ⏯ button continues the same task.
- "Task done too ✓" isn't available in the floating window; use the sidebar instead.
- Keep the sidebar open (it can stay in the background). Closing the sidebar closes the floating timer.
- Requires a Chromium-based app or browser (the Amplenote desktop app, Chrome, or Edge). Firefox isn't supported.

### Unconfirmed pomodoros

Amplenote plugins can't send system notifications. You'll only know time is up if:

- the sidebar is open: a chime plays and repeats every 2 minutes while waiting for confirmation. Browsers only allow audio after a click inside the panel, so if you started from a task's `!` menu, click anywhere in the sidebar once or the first chime may be silent; or
- you're using Amplenote: a dialog pops up.

If the sidebar is closed and you're away from Amplenote, you'll likely miss the confirmation window. The pomodoro is then logged as unripe (`🫑 … unconfirmed`, at the time it ended) and doesn't count; the task stays on the timer, so "🍅 One more (same task)" picks it up again. Keep the sidebar open while the timer runs, or use the floating timer.

## Log format

In today's Daily Jot:

```markdown
## Pomodoro Log
- 09:25 🍅 Write report ([note](https://www.amplenote.com/notes/...)) 25m · mi9x4k-3fa1zq
- 10:02 🍅 Write report ([note](https://www.amplenote.com/notes/...)) 30m · mi9z8c-k20pwd
- 10:50 🍅 Write report ([note](https://www.amplenote.com/notes/...)) 12m ✅ · mia2bq-7xv0nn
- 11:30 🫑 Review PR ([note](https://www.amplenote.com/notes/...)) 25m unfocused · mia4a6-e81hcs
- 14:25 🫑 Review PR ([note](https://www.amplenote.com/notes/...)) 25m unconfirmed · miaaz2-0qd3ut
```

- Minutes reflect the time actually worked, rounded to the nearest minute (at least 1): "+5 min" extensions count, while pauses and time spent waiting to confirm don't.
- `✅` means the task was checked off with that pomodoro.
- `🫑 … unfocused` is an unripe pomodoro marked "🫑 Not focused". It doesn't count.
- `🫑 … unconfirmed` is a pomodoro that wasn't confirmed within the confirmation window. It doesn't count either.
- Each pomodoro goes in the Daily Jot for the day it ended, even if you confirm it after midnight.
- The ID at the end identifies the pomodoro. AmplePomo checks for it before writing, which helps prevent a pomodoro from being logged twice; duplicates can still happen if two devices log the same pomodoro at the same moment, or if the ID was deleted.
- New lines are appended to an existing `Pomodoro Log` section; if there isn't one, the section is added at the end of the note. If the note has more than one `Pomodoro Log` section, nothing is written until you merge them.
- If a log line can't be written, you're notified with the date of the Daily Jot it's for. Unwritten lines are saved and retried at most once a minute while AmplePomo runs. Up to 20 unwritten lines are kept; if older ones have to be dropped, you're notified.

## Settings

Enter numbers (in minutes or pomodoros) on the plugin's settings page. Leave a setting blank to use its default; values that aren't positive numbers, or are over 1440, also fall back to the default.

| Setting | Meaning | Default |
|---|---|---|
| Work minutes | Length of a pomodoro | 25 |
| Short break minutes | Length of a short break | 5 |
| Long break minutes | Length of a long break | 15 |
| Pomodoros before long break | Every Nth pomodoro of the day is followed by a long break | 4 |
| Confirmation window minutes | How long after time is up you have to press "Pomodoro done ✓" or "+5 min" before the pomodoro is logged as unripe 🫑 | 10 |
| Pomodoros before split hint | Suggest splitting a task when it reaches this many 🍅 (and at every multiple after that) | 6 |

The daily counts (`Today 🍅 × N · 🫑 × M`) reset at midnight, and long breaks follow the 🍅 count.

"Confirmation window minutes" used to be called "Pack window minutes". The old name still works if you configured it before: whenever "Confirmation window minutes" is blank or invalid, the old setting is used before falling back to the default.

## Using more than one device

The timer's state is saved in the plugin's settings, which Amplenote syncs across your devices. Every save is timestamped, and the newest one wins: if you start a pomodoro on your computer, your phone picks it up the next time AmplePomo runs there. How quickly that happens depends on Amplenote's settings sync, so the timer works best when used on one device at a time. Two devices that settle the same pomodoro at the same moment may both log it.

## Your data

AmplePomo runs entirely inside Amplenote and makes no network requests.

- **Reads**: your tasks (to list today's scheduled tasks and look up the task you start), and the Daily Jot for the day a pomodoro ended.
- **Writes**: one line per finished pomodoro under `## Pomodoro Log` in the Daily Jot for the day it ended (or an earlier day's Daily Jot, for a line written late), and marks the task complete when you press "✓ Task done" or "Task done too ✓". The task's text is never changed.
- **Stores**: the timer's state and per-task pomodoro counts in the plugin's own settings (`pomoState`), which Amplenote syncs across your devices. Until a log line is written, its full text (including the task text and note link) is temporarily stored there too. Counts for tasks that were finished, dismissed, or deleted are cleared once a day.

## Development

The entire plugin lives in `plugin.js`: a single object literal with no build step, ready to paste into Amplenote.

Run the tests (Node 18.13+):

```sh
node --test
```

The tests in `test/plugin.test.mjs` drive the plugin with a mock `app` object and a controllable clock.

For a quick manual test, set Work minutes, Short break minutes, and Confirmation window minutes to `1`.

The version is defined in `constants.VERSION` at the top of `plugin.js`; changes are listed in [CHANGELOG.md](CHANGELOG.md), and [PUBLISHING.md](PUBLISHING.md) covers the Plugin Directory listing and release checklist.

## License

[MIT](LICENSE)

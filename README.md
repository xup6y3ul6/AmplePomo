# AmplePomo

A task-linked Pomodoro timer for Amplenote. Start a pomodoro from any task in one click. Finished pomodoros are logged to the Daily Jot for the day the pomodoro ended, and the task's text is never changed.

- **Start from a task**: use any task's `!` menu, or pick one of today's scheduled tasks (from your task domains) in the sidebar.
- **Confirm when time's up**: a chime plays and you press "Pomodoro done ✓" to count it, or "+5 min" to keep going. If you don't confirm within the confirmation window, the pomodoro is logged as unripe 🫑 (unconfirmed) and doesn't count.
- **Finish early**: if the task is done before time is up, press "✓ Task done". The pomodoro counts with the minutes actually worked, and the task is checked off.
- **Not focused 🫑**: if you didn't really focus, mark the pomodoro as unripe. It's logged with 🫑 so you can look back on it, but it doesn't count, and there's no break.
- **Automatic breaks**: a 5-minute break starts after each pomodoro that counts (not after an unripe 🫑 one), and every 4th one gets a 15-minute long break. When the break ends, the timer waits for you.
- **Log**: one line per pomodoro under `## Pomodoro Log` in the Daily Jot for the day the pomodoro ended. The plugin also counts pomodoros per task and shows the count in the sidebar and the floating timer.
- **Split hint**: when a task reaches 6 🍅 (about 2.5 hours), you're asked whether to split it into smaller tasks.
- **Floating timer**: an always-on-top mini window you can see from other apps.

> Works best on desktop and web, where the timer lives in the sidebar. On mobile there is no sidebar: start pomodoros from a task's `!` menu or `Ctrl/Cmd-O`, and the timer moves on whenever you navigate.

## Install

Once AmplePomo is listed in the [Amplenote Plugin Directory](https://www.amplenote.com/plugins), install it from there: search for "AmplePomo" and press "Install".

Until then, or to try a change, install it by hand:

1. Create a new note in Amplenote, for example "AmplePomo Plugin".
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

3. Below the table, insert a code block and paste **all** of `plugin.js` into it.
4. In Amplenote, go to Account Settings → Plugins → "Add plugin" and choose this note. The plugin reloads whenever you edit the code in the note.

## Usage

| To | Do this |
|---|---|
| Start from a task | Task's `!` menu → "🍅 Start Pomodoro". Works for a task in any note |
| Start from today's schedule | When the sidebar is idle, click a task under "Today's scheduled tasks"; or `Ctrl/Cmd-O` → "AmplePomo: Start a task from today" (also works on mobile) |
| Reopen the timer | `Ctrl/Cmd-O` → "AmplePomo: Open timer" |
| Confirm without the sidebar | `Ctrl/Cmd-O` → "AmplePomo: Confirm done ✓" |
| Mark it as not focused | "🫑 Not focused" in the sidebar or the time's-up dialog, or `Ctrl/Cmd-O` → "AmplePomo: Not focused 🫑" |
| Discard the current pomodoro | "■ Discard" in the sidebar, or `Ctrl/Cmd-O` → "AmplePomo: Stop" |

"Today's scheduled tasks" lists unfinished tasks whose start time is today (the ones on your calendar), sorted by time. It covers the notes in your task domains; a task in a note outside them won't be listed, but you can still start it from its `!` menu. The list refreshes every 5 minutes, or press ↻.

Sidebar buttons by phase:

| Phase | Buttons |
|---|---|
| 🍅 Focus | Pause / Resume, ✓ Task done, 🫑 Not focused, ■ Discard |
| ✋ Time's up | Pomodoro done ✓, Task done too ✓, +5 min (can be pressed repeatedly), 🫑 Not focused |
| ☕ Break | ▶ Continue task (ends the break and starts the next pomodoro), ⏭ End break |
| Ready | 🍅 One more (same task), plus today's scheduled tasks |

What the buttons do:

- **Pause**: freezes the countdown; "Resume" picks up where it left off. Paused time isn't logged.
- **Discard**: ends the pomodoro without logging it or counting it toward the task. Use it for a pomodoro you started by mistake.
- **🫑 Not focused**: the pomodoro happened, but you weren't focused. It's logged with 🫑 and the minutes worked, but it doesn't count toward today's 🍅, the task's count or the long-break cycle, and no break follows. The timer goes back to Ready with the same task, so "🍅 One more" retries it. The sidebar shows today's unripe ones next to the 🍅 count, for example `Today 🍅 × 3 · 🫑 × 1`.
- **Pomodoro done ✓**: the pomodoro counts; the task stays open for more pomodoros.
- **✓ Task done** / **Task done too ✓**: the pomodoro counts (with the actual minutes if cut short) and the task is checked off in Amplenote.

### Several pomodoros per task

A task can take many pomodoros. The plugin keeps a count per task without touching the task's text:

- Focus: `Write report · #2`
- Break: `Just finished #2: Write report`
- Ready: `Last: Write report (2 done)`; press "🍅 One more (same task)" to continue. Today's task list shows 🍅×2 too.

"Pomodoro done ✓" only ends the current pomodoro. "✓ Task done" checks the task off and clears its count. The split hint is based on this count.

### Floating timer

"⧉ Floating timer" in the sidebar opens an always-on-top mini window (the browser's picture-in-picture), so you can see the countdown from other apps. It flashes when time's up.

- The window only has the browser's own media buttons, which appear on hover. The plugin can't add its own buttons: the sidebar is an iframe, and Document Picture-in-Picture, which would allow custom buttons, is blocked in iframes.
- Focus: the middle ⏯ pauses and resumes.
- Time's up: the middle ⏯ or the right ▷| is "Pomodoro done ✓"; the left |◁ is "+5 min". The bottom of the window says so too.
- Break, or ready after one: the middle ⏯ continues the same task.
- "Task done too ✓" isn't available there; use the sidebar.
- Keep the sidebar open (it can be in the background). Closing the sidebar closes the floating timer.
- Needs a Chromium-based environment (the Amplenote desktop app, Chrome, Edge). Firefox isn't supported.

### Unconfirmed pomodoros

Amplenote plugins can't send system notifications. You'll only notice that time is up if:

- the sidebar is open: a chime plays, and repeats every 2 minutes while waiting for confirmation. Browsers only allow sound after a click, so if you started from a task's `!` menu, click anywhere in the sidebar once, or the first chime may be silent; or
- you're using Amplenote: a dialog pops up.

If the sidebar is closed and you're away from Amplenote, you'll likely miss the confirmation window. The pomodoro is then logged as unripe (🫑 … unconfirmed, at the time it ended) and doesn't count; the task stays on the timer, so "🍅 One more" picks it up again. **Keep the sidebar open while the timer runs**, or use the floating timer.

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

- Minutes are the time actually worked, rounded to the nearest minute (at least 1): "+5 min" extensions count, pauses and the time spent waiting for you to confirm don't.
- ✅ means the task was finished with that pomodoro.
- 🫑 … unfocused is an unripe pomodoro, marked "Not focused". It doesn't count.
- 🫑 … unconfirmed is a pomodoro that wasn't confirmed within the confirmation window. It doesn't count either.
- A pomodoro goes in the Daily Jot of the day it ended, even if you confirm it after midnight.
- The code at the end identifies the pomodoro. AmplePomo looks for it before writing, which keeps a pomodoro from being logged twice; that can't be guaranteed if two devices log the same pomodoro at the same moment, or if the code was deleted.
- New lines go at the end of an existing `Pomodoro Log` section; if there isn't one, the section is added at the end of the note. If the note has more than one, nothing is written until you merge them.
- If a new line can't be written, you're told, with the day of the Daily Jot it's for. The line is kept and retried at most once a minute while AmplePomo runs. Up to 20 unwritten lines are kept; if older ones have to be dropped, you're told.

## Settings

Enter numbers (minutes or pomodoros) on the plugin's settings page. Leave a setting empty to use its default; a value that isn't a positive number, or is over 1440, also falls back to the default.

| Setting | Meaning | Default |
|---|---|---|
| Work minutes | Length of a pomodoro | 25 |
| Short break minutes | Length of a short break | 5 |
| Long break minutes | Length of a long break | 15 |
| Pomodoros before long break | Every Nth pomodoro of the day is followed by a long break | 4 |
| Confirmation window minutes | Confirmation window: how long after time's up you have to press "Pomodoro done ✓" or "+5 min" before the pomodoro is logged as unripe 🫑 | 10 |
| Pomodoros before split hint | Suggest splitting a task when it reaches this many 🍅 (and every multiple after that) | 6 |

The daily counts ("Today 🍅 × N · 🫑 × M") reset at midnight, and long breaks follow the 🍅 count.

"Confirmation window minutes" used to be called "Pack window minutes". The old name still works if you set it before: when "Confirmation window minutes" is empty or not valid, the old setting is used, and then the default.

## Using more than one device

The timer's state is saved in the plugin's settings, which Amplenote syncs between your devices. Every save is time-stamped, and the newest one wins: if you start a pomodoro on your computer, your phone picks it up the next time AmplePomo runs there. How quickly that happens depends on Amplenote's settings sync, so the timer works best when you use it on one device at a time. Two devices that settle the same pomodoro at the same moment may both log it.

## Your data

AmplePomo runs entirely inside Amplenote and makes no network requests.

- **Reads**: your tasks (to list today's scheduled tasks and to look up the task you start), and the Daily Jot of the day a pomodoro ended.
- **Writes**: one line per finished pomodoro under `## Pomodoro Log` in the Daily Jot of the day it ended (an earlier day's, for a line written late), and the task's completion when you press "✓ Task done". The task's text is never changed.
- **Stores**: the timer's state and a count of pomodoros per task, in the plugin's own settings (`pomoState`), which Amplenote syncs between your devices. Until a log line is written, its full text (task text and note link included) is kept there too. Counts for tasks that were finished, dismissed or deleted are cleared once a day.

## Development

The whole plugin is `plugin.js`: a single object literal with no build step, ready to paste into Amplenote.

Run the tests (Node 18.13+):

```sh
node --test
```

The tests in `test/plugin.test.mjs` drive the plugin with a mock `app` object and a controllable clock.

For a quick manual test, set Work, Short break and Confirmation window to `1` minute.

The version is in `constants.VERSION` at the top of `plugin.js`; changes are listed in [CHANGELOG.md](CHANGELOG.md). [PUBLISHING.md](PUBLISHING.md) has the Plugin Directory listing and the release checklist.

## License

[MIT](LICENSE)

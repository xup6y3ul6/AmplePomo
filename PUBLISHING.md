# Publishing AmplePomo

How to list AmplePomo in the [Amplenote Plugin Directory](https://www.amplenote.com/plugins) and ship updates.

## Before the first publish

- [ ] An Unlimited subscription, which Amplenote requires to publish a note. If you don't have one, you can email support@amplenote.com about the plugin to ask for a complimentary one.
- [ ] Two notes, so you can work on the plugin without shipping unfinished code:
  - **AmplePomo (dev)**: your personal note for development and testing.
  - **AmplePomo**: the public note. Update it only when releasing; every edit to its code block goes live right away to everyone who installed the plugin.
- [ ] Make sure the public note isn't archived (the current plugin note has the `auto-archived` tag, so unarchive it first).
- [ ] The public note uses the metadata table below, with screenshots placed in the `instructions` cell.
- [ ] `node --test` passes, and the manual checks below are complete.
- [ ] Optional: host the code in a public GitHub repository and sync it to the note with the GitHub→Amplenote plugin, as Amplenote recommends. A public repo also lets users inspect the code before installing.

## Publishing

1. Open the public note and publish it (note menu → Publish).
2. In the publish dialog, expand the note token and check the box to publish it to the Amplenote Plugin Directory.
3. The listing appears within a few hours. Later edits to `name`, `description`, and `instructions` sync to the listing every couple of hours.
4. Optional: open your listing while logged in and upload a preview image. An uploaded image takes precedence over images in `instructions`.

## Metadata table for the public note

Amplenote only uses the first code block in the note, so keep `plugin.js` in a single code block below the table.

| | |
|---|---|
| name | AmplePomo |
| icon | timer |
| description | Pomodoro timer for your tasks: start from any task, confirm when time's up, and log every pomodoro to your Daily Jot. |
| instructions | *(see below)* |
| setting | Work minutes |
| setting | Short break minutes |
| setting | Long break minutes |
| setting | Pomodoros before long break |
| setting | Confirmation window minutes |
| setting | Pomodoros before split hint |

### `instructions` cell

The directory displays this cell on the plugin's listing page. Paste the text below into it, along with your screenshots: images in this cell (inline or in a Rich Footnote) form the listing's carousel in order. If the cell gets too long, move "How it works" and "Your data" into a Rich Footnote.

> Start a pomodoro from any task, without changing its text.
>
> **Start:** Open any task's `!` menu → "🍅 Start Pomodoro", or open the sidebar timer and pick one of today's scheduled tasks. On mobile, use `Ctrl/Cmd-O` → "AmplePomo: Start a task from today".
>
> **How it works:** When time is up, a chime plays (if you started from a task's `!` menu, click anywhere in the sidebar once so the browser allows sound). Press "Pomodoro done ✓" to count the pomodoro, or "+5 min" to keep going. If you don't confirm within the confirmation window (10 minutes by default), the pomodoro is logged as unripe 🫑 and doesn't count. If you finish the task early, press "✓ Task done" to count the minutes worked and check the task off. If you weren't focused, press "🫑 Not focused" to log it as unripe so you can look back on it, without counting it or starting a break. A 5-minute break starts after each counted pomodoro, and every 4th gets a 15-minute long break. Each pomodoro is logged on one line under "Pomodoro Log" in the Daily Jot for the day it ended. "⧉ Floating timer" opens an always-on-top countdown you can see from other apps (Chromium-based apps and browsers only).
>
> **Tips:** Keep the sidebar open while the timer runs, since plugins can't send system notifications. You can adjust all durations on the plugin's settings page. The timer syncs across devices, though it works best on one device at a time.
>
> **Your data:** AmplePomo makes no network requests. It reads your tasks and the Daily Jot for the day the pomodoro ended. It writes only to the "Pomodoro Log" section of the Daily Jot (for the day the pomodoro ended, even if written late) and checks off a task when you press "✓ Task done" or "Task done too ✓". The timer's state, per-task pomodoro counts, and any unwritten log lines (including their task text and note link) are stored in the plugin's own settings, which sync across devices.
>
> Version 1.0.0 · Source, changelog and issues: *(GitHub URL)*

### Screenshots

The directory displays 300px-tall thumbnails (typically 482×300) in a carousel, so take several. Crop each screenshot to roughly 16:10 around the sidebar.

1. Focus: the sidebar ring with a task name and "· #2".
2. Time's up: the orange "✋ Time's up: confirm" with its four buttons.
3. Break, with "▶ Continue task".
4. Idle, with "Today's scheduled tasks" and 🍅×N counts.
5. The floating timer over another app.
6. A Daily Jot with a few `Pomodoro Log` lines, including a 🫑 one.

Take some in dark mode too.

## Manual checks before a release

Set Work minutes, Short break minutes, and Confirmation window minutes to `1`, then check:

- [ ] Desktop app: start from a task's `!` menu, confirm, take the break, then "One more".
- [ ] Let one pomodoro go unconfirmed: a "🫑 … unconfirmed" line is logged at the time it ended, and the task stays on the timer.
- [ ] Browser (Chrome): the floating timer opens, and its media buttons do what the bottom line says.
- [ ] Firefox: "⧉ Floating timer" shows the "isn't available" message instead of failing silently.
- [ ] Mobile app: start from `Ctrl/Cmd-O`; the deadline alert shows; navigating moves the timer on.
- [ ] Two devices: start on one; the other shows the running pomodoro after a moment.
- [ ] A new account, or a day with no Daily Jot yet: the log section gets created.
- [ ] Dark mode looks right.

## Releasing an update

1. Make and test the change in the dev note (`node --test`, plus any manual checks above that it affects).
2. Bump `constants.VERSION` in `plugin.js` and the version line in `instructions`. The plugin doesn't read `VERSION`; it only marks which release the pasted code belongs to.
3. Add an entry to `CHANGELOG.md`.
4. Paste the updated `plugin.js` into the public note's code block. Everyone who installed it gets the new version.
5. Be careful when renaming a setting or changing the structure of `pomoState`. Existing users already have values saved under the old names, so keep supporting them as fallbacks (see how `_config` reads "Pack window minutes").

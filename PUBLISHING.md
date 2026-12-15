# Publishing AmplePomo

How to list AmplePomo in the [Amplenote Plugin Directory](https://www.amplenote.com/plugins) and ship updates to it.

## Before the first publish

- [ ] An Unlimited subscription, which you need to publish a note. If you don't have one, you can email support@amplenote.com about the plugin and ask for a complimentary one.
- [ ] Two notes, so that you can work on the plugin without shipping half-done code:
  - **AmplePomo (dev)**: the note you install yourself and edit while working.
  - **AmplePomo**: the public note. Update it only when you release. Every edit to its code block reaches everyone who installed the plugin right away.
- [ ] The public note isn't archived. The current plugin note has the `auto-archived` tag, so unarchive it first.
- [ ] The public note uses the metadata table below, with the screenshots in the `instructions` cell.
- [ ] `node --test` passes, and the manual checks below have been done.
- [ ] Optional: put the code in a public GitHub repository and sync it to the note with the GitHub→Amplenote plugin, which Amplenote recommends. A public repo also lets people read the code before they install it.

## Publishing

1. Open the public note and publish it (note menu → Publish).
2. In the publish dialog, expand the note token and check the box that publishes it to the Amplenote Plugin Directory.
3. The listing shows up within a few hours. Later changes to `name`, `description` and `instructions` reach the listing every couple of hours.
4. Optional: open your listing while logged in and upload a preview image. An uploaded image takes precedence over the images in `instructions`.

## Metadata table for the public note

Only the first code block in the note is used, so keep `plugin.js` in a single code block below the table.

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

The directory shows this cell on the listing page. Paste the text below into it, and put the screenshots in the same cell: images in the cell, inline or in a Rich Footnote, become the listing's carousel, in order. If the cell gets too long, move "How it works" and "Your data" into a Rich Footnote.

> **Start a pomodoro from any task, without changing its text.**
>
> **Start:** open a task's `!` menu → "🍅 Start Pomodoro". Or open the sidebar timer and pick one of today's scheduled tasks. On mobile, use `Ctrl/Cmd-O` → "AmplePomo: Start a task from today".
>
> **How it works:** when time is up, a chime plays (if you started from a task's `!` menu, click the sidebar once so the browser allows sound). Press "Pomodoro done ✓" to count the pomodoro, or "+5 min" to keep going. If you don't confirm within the confirmation window (10 minutes by default), the pomodoro is logged as unripe 🫑 and doesn't count. Finished early? Press "✓ Task done": the pomodoro counts with the minutes you worked, and the task is checked off. Didn't really focus? Press "🫑 Not focused": the pomodoro is logged as unripe so you can look back on it, but it doesn't count. A 5-minute break follows each pomodoro that counts, and every 4th one gets a 15-minute break. Each pomodoro is logged as one line under "Pomodoro Log" in the Daily Jot for the day the pomodoro ended. "⧉ Floating timer" opens an always-on-top countdown you can see from other apps (Chromium-based apps and browsers only).
>
> **Tips:** keep the sidebar open while the timer runs, since plugins can't send system notifications. All durations can be changed on the plugin's settings page. The timer syncs between devices, but works best on one device at a time.
>
> **Your data:** AmplePomo makes no network requests. It reads your tasks and the Daily Jot for the day the pomodoro ended. It writes only to the "Pomodoro Log" section of the Daily Jot and checks off a task when you press "Task done". The timer's state, the pomodoro counts per task, and any log line not written yet (with its task text and note link) are kept in the plugin's own settings, which sync between devices. A line written late goes to the Daily Jot of the day the pomodoro ended.
>
> Version 1.0.0 · Source, changelog and issues: *(GitHub URL)*

### Screenshots

The directory shows thumbnails 300px tall (typically 482×300) in a carousel, so take several. Crop each one to roughly 16:10 around the sidebar.

1. Focus: the sidebar ring with a task name and "· #2".
2. Time's up: the orange "✋ Time's up: confirm" with its four buttons.
3. Break, with "▶ Continue task".
4. Idle, with "Today's scheduled tasks" and 🍅×N counts.
5. The floating timer over another app.
6. A Daily Jot with a few `Pomodoro Log` lines, including a 🫑 one.

Take some in dark mode too.

## Manual checks before a release

Set Work, Short break and Confirmation window to `1` minute, then check:

- [ ] Desktop app: start from a task's `!` menu, confirm, take the break, then "One more".
- [ ] Let one pomodoro go unconfirmed: a "🫑 … unconfirmed" line is logged at the time it ended, and the task stays on the timer.
- [ ] Browser (Chrome): the floating timer opens, and its media buttons do what the bottom line says.
- [ ] Firefox: "⧉ Floating timer" shows the "isn't available" message instead of failing silently.
- [ ] Mobile app: start from `Ctrl/Cmd-O`; the deadline alert shows; navigating moves the timer on.
- [ ] Two devices: start on one; the other shows the running pomodoro after a moment.
- [ ] A new account, or a day with no Daily Jot yet: the log section gets created.
- [ ] Dark mode looks right.

## Releasing an update

1. Make and test the change in the dev note (`node --test`, plus the manual checks above that it touches).
2. Bump `constants.VERSION` in `plugin.js`, and the version line in `instructions`. The plugin doesn't read `VERSION`; it marks which release the pasted code is.
3. Add an entry to `CHANGELOG.md`.
4. Paste the new `plugin.js` into the public note's code block. Everyone who installed it gets the new version.
5. Be careful when you rename a setting or change the shape of `pomoState`. Installed users already have values saved under the old names, so keep reading the old name too (see how `_config` reads "Pack window minutes").

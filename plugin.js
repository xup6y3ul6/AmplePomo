{
  // AmplePomo - task-linked Pomodoro timer for Amplenote.
  // Paste this whole file into the code block of the plugin note.
  constants: {
    VERSION: "1.0.0",
    STATE_KEY: "pomoState",
    LOG_HEADING: "Pomodoro Log",
    EXTEND_MINUTES: 5,
    TOMATO: "🍅",
    UNRIPE: "🫑", // a pomodoro that was sat through but not focused on
  },

  // ===========================================================================
  // Entry points
  // ===========================================================================

  taskOption: {
    "🍅 Start Pomodoro": async function(app, task) {
      await this._startWithConfirm(app, this._taskRef(task));
    },
  },

  appOption: {
    "Start a task from today": async function(app) {
      await this._reconcile(app);
      const tasks = await this._todayTasks(app);
      if (!tasks || !tasks.length) {
        await app.alert(`${tasks ? "No tasks are scheduled for today." : "Couldn't load today's tasks."} ` +
          "You can also start from any task's ! menu → \"🍅 Start Pomodoro\".");
        return;
      }
      const uuid = await app.prompt("Which task do you want to work on?", {
        inputs: [{
          label: "Today's scheduled tasks",
          type: "select",
          options: tasks.map(t => ({ label: `${this._clock(t.startAt)} ${t.text}`, value: t.uuid })),
        }],
      });
      if (uuid) await this._startByUUID(app, uuid);
    },
    "Open timer": async function(app) {
      await this._reconcile(app);
      await this._openTimer(app);
    },
    "Confirm done ✓": {
      check(app) {
        return this._phaseNow(app) === "pack";
      },
      run: async function(app) {
        await this._reconcile(app);
        await this._pack(app);
      },
    },
    "Not focused 🫑": {
      check(app) {
        const phase = this._phaseNow(app);
        return phase === "work" || phase === "pack";
      },
      run: async function(app) {
        await this._reconcile(app);
        await this._alone(this._unripe(app));
      },
    },
    "Stop": {
      check(app) {
        return this._phaseNow(app) !== "idle";
      },
      run: async function(app) {
        await this._reconcile(app);
        await this._stop(app);
      },
    },
  },

  // Fallback for when the sidebar is closed (or on mobile): any navigation
  // gives the timer a chance to advance.
  async onNavigate(app) {
    await this._reconcile(app);
  },

  async renderEmbed(app) {
    const state = await this._reconcile(app);
    return this._html(this._view(app, state), app.context && app.context.lightDarkMode === "dark");
  },

  async onEmbedCall(app, action, arg) {
    await this._reconcile(app);
    if (action === "tasks") return this._todayTasks(app);
    const handlers = {
      start: () => this._startByUUID(app, arg, false),
      again: () => this._again(app, false),
      pack: () => this._pack(app),
      finish: () => this._finish(app),
      unripe: () => this._alone(this._unripe(app)),
      extend: () => this._extend(app),
      pause: () => this._pause(app),
      resume: () => this._resume(app),
      stop: () => this._stop(app),
    };
    // Commands carry the token of the view the sidebar was showing. One without it, or meant for
    // another pomodoro or phase (the timer moved on, e.g. on another device), is ignored and the
    // sidebar gets the current view. "start" names its task instead, and asks before replacing one.
    const stale = action !== "start" && arg !== this._token(this._state);
    if (Object.hasOwn(handlers, action) && !stale) await handlers[action]();
    return this._view(app, this._state);
  },

  // ===========================================================================
  // State
  // ===========================================================================

  _now() {
    return Date.now();
  },

  _config(app) {
    // `names` lists the current setting name first, then older names it replaced.
    const read = (names, fallback) => {
      for (const name of [].concat(names)) {
        // Number(), unlike parseFloat, rejects "25abc"; the cap (a day) also rules out Infinity.
        const value = Number(app.settings && app.settings[name]);
        if (value > 0 && value <= 1440) return value;
      }
      return fallback;
    };
    const atLeastOne = value => Math.max(1, Math.round(value));
    const workMinutes = read("Work minutes", 25);
    return {
      workMinutes,
      workMs: workMinutes * 60000,
      shortMs: read("Short break minutes", 5) * 60000,
      longMs: read("Long break minutes", 15) * 60000,
      longEvery: atLeastOne(read("Pomodoros before long break", 4)),
      packMs: read(["Confirmation window minutes", "Pack window minutes"], 10) * 60000,
      splitEvery: atLeastOne(read("Pomodoros before split hint", 6)),
    };
  },

  _idleState() {
    return {
      phase: "idle",         // idle | work | pack (time's up, waiting for confirmation) | break
      pomoId: null,          // the latest pomodoro, kept through its break and after, so a stale command can't act on a newer one
      pomoStart: null,       // when the current pomodoro started (shifted by pauses); used for logged minutes
      phaseStart: null,      // when the current phase started; used for the progress ring
      endsAt: null,          // work/break: phase end; pack: confirmation deadline
      pausedRemaining: null, // ms left while paused (work/break only)
      task: null,            // { uuid, noteUUID, text }; kept after a pomodoro so "one more" can reuse it
      counts: {},            // task uuid -> pomodoros done on it (cleared when the task is finished)
      doneToday: 0,
      unripeToday: 0,        // pomodoros marked "not focused" today; they don't count toward anything
      day: null,
      updatedAt: 0,          // when this state was last saved; the newest save wins across devices
      pendingLogs: [],       // { id, at, line }: Daily Jot lines that couldn't be written yet
    };
  },

  // this._state is the source of truth while the plugin is loaded. The saved copy
  // in app.settings replaces it only when it is newer: that is how a change made on
  // another device (or in another window) gets picked up. An older saved copy is
  // ignored, since setSetting isn't guaranteed to show up in app.settings right away.
  _load(app) {
    const saved = this._saved(app);
    if (!this._state || (saved && (saved.updatedAt || 0) > (this._state.updatedAt || 0))) {
      // The newer save wins, but keeps the log lines still pending here.
      const local = this._state ? this._state.pendingLogs : [];
      this._state = Object.assign(this._idleState(), saved);
      this._set({ pendingLogs: this._pendingWith(app, local) });
    }
    const today = new Date(this._now()).toDateString();
    if (this._state.day !== today) this._set({ day: today, doneToday: 0, unripeToday: 0 });
    return this._state;
  },

  _saved(app) {
    const raw = app.settings && app.settings[this.constants.STATE_KEY];
    if (!raw) return null;
    try {
      const saved = JSON.parse(raw);
      // Valid JSON isn't necessarily a valid state: check what the timer relies on.
      // Fields older versions didn't save may be missing; the defaults fill them in.
      const has = (key, test) => saved[key] == null || test(saved[key]);
      const count = n => Number.isInteger(n) && n >= 0;
      const active = saved && saved.phase !== "idle", working = saved && (saved.phase === "work" || saved.phase === "pack");
      const valid = saved && ["idle", "work", "pack", "break"].includes(saved.phase) &&
        saved.counts && typeof saved.counts === "object" && !Array.isArray(saved.counts) && Object.values(saved.counts).every(count) &&
        has("doneToday", count) && has("unripeToday", count) && has("pendingLogs", Array.isArray) &&
        ["pomoStart", "phaseStart", "endsAt", "pausedRemaining", "updatedAt"].every(key => has(key, Number.isFinite)) &&
        (!active || (Number.isFinite(saved.endsAt) && Number.isFinite(saved.phaseStart))) &&
        (!working || (Number.isFinite(saved.pomoStart) && typeof saved.pomoId === "string" && saved.pomoId !== ""));
      if (!valid) throw new Error("not a valid state");
      // A broken pending log line is dropped on its own, without the rest of the state.
      const logs = (saved.pendingLogs || []).filter(e => e && typeof e.id === "string" && e.id && Number.isFinite(e.at) && typeof e.line === "string");
      if (logs.length < (saved.pendingLogs || []).length) console.warn("AmplePomo: ignoring unreadable pending log lines");
      return Object.assign(saved, { pendingLogs: logs });
    } catch (error) {
      if (!this._warnedUnreadable) console.error("AmplePomo: ignoring unreadable state", error);
      this._warnedUnreadable = true;
      return null;
    }
  },

  // Synchronous on purpose: check-then-set must not straddle an await, or two
  // concurrent calls could both settle the same phase.
  _set(patch) {
    this._state = Object.assign({}, this._state, patch);
    return this._state;
  },

  _goIdle() {
    this._set({ phase: "idle", pomoStart: null, phaseStart: null, endsAt: null, pausedRemaining: null });
  },

  // Callers _set() and then _persist() with no await in between, so the stamp
  // below always belongs to the change being saved. Given `previous` (the state before
  // that change), a refused save puts it back, unless something newer happened meanwhile,
  // asks the user to try again and returns false. (If the save did land despite the error,
  // the saved copy is newer and wins on the next load.)
  async _persist(app, previous) {
    const saving = this._set({ updatedAt: Math.max(this._now(), (this._state.updatedAt || 0) + 1) });
    try {
      await app.setSetting(this.constants.STATE_KEY, JSON.stringify(saving));
      return true;
    } catch (error) {
      if (!previous) throw error;
      const restored = this._state === saving;
      if (restored) this._state = previous;
      console.error("AmplePomo: couldn't save", error);
      this._notify(app, `🍅 Couldn't save the timer (${error.message})${restored ? ", so nothing changed. Please try again." : "."}`);
      return false;
    }
  },

  // Settling a pomodoro (saving it, checking the task off) runs alone: every entry point waits
  // for it in _reconcile, so nothing reads, logs or saves a half-settled state meanwhile.
  _alone(settling) {
    this._settling = settling.catch(() => {});
    return settling;
  },

  // Once a day, forget the pomodoro counts of tasks that were checked off,
  // dismissed or deleted outside the plugin, so the saved state doesn't keep growing.
  async _pruneCounts(app) {
    const day = this._state.day;
    if (this._prunedDay === day) return;
    this._prunedDay = day;
    const uuids = Object.keys(this._state.counts || {});
    if (!uuids.length) return;

    const gone = [];
    await Promise.all(uuids.map(async uuid => {
      try {
        const task = await app.getTask(uuid);
        if (!task || task.completedAt || task.dismissedAt) gone.push(uuid);
      } catch (error) {
        // Keep the count if the task can't be looked up right now.
      }
    }));
    // Read the counts again after the awaits: they may have changed meanwhile.
    const counts = Object.assign({}, this._state.counts);
    const removed = gone.filter(uuid => uuid in counts);
    if (!removed.length) return;
    removed.forEach(uuid => delete counts[uuid]);
    this._set({ counts });
    await this._persist(app);
  },

  // The phase _reconcile would move to right now, without saving, logging or alerting
  // anything: appOption checks only decide whether to show an option.
  _phaseNow(app) {
    const s = this._load(app), now = this._now();
    if (s.phase === "idle" || s.pausedRemaining != null || now < s.endsAt) return s.phase;
    return s.phase === "work" && now < s.endsAt + this._config(app).packMs ? "pack" : "idle";
  },

  // Applies time-driven transitions. Idempotent; every entry point calls it first, so the
  // actions below (_again, _pack, _finish, _unripe, _extend, _pause, _resume, _stop) don't.
  async _reconcile(app) {
    await this._settling;
    this._load(app);
    await this._pruneCounts(app);
    await this._writeLogs(app);
    const s = this._state;
    const now = this._now();
    if (s.phase === "idle" || s.pausedRemaining != null || now < s.endsAt) return s;

    const cfg = this._config(app);
    if (s.phase === "work" && now < s.endsAt + cfg.packMs) {
      this._set({ phase: "pack", phaseStart: s.endsAt, endsAt: s.endsAt + cfg.packMs });
      await this._persist(app);
      // The alert can stay open for a while. Its answer only counts if the same
      // pomodoro is still waiting for confirmation, not one started after it.
      const pomoId = s.pomoId;
      // app.alert always has a primary ("DONE") button that returns -1; make it the confirm button.
      this._notify(app, "🍅 Time's up! Is this pomodoro done?", {
        primaryAction: { label: "Pomodoro done ✓" },
        actions: [
          { label: "Task done too ✓", value: "finish" },
          { label: `+${this.constants.EXTEND_MINUTES} min`, value: "extend" },
          { label: `Not focused ${this.constants.UNRIPE}`, value: "unripe" },
        ],
      }, async choice => {
        // Only while it's (still) time's up; onEmbedCall reconciles, and ignores the choice if this pomodoro is gone.
        if (this._phaseNow(app) === "pack") await this.onEmbedCall(app, choice === -1 ? "pack" : choice, pomoId);
      });
    } else if (s.phase === "work" || s.phase === "pack") {
      // Not confirmed in time: log it as unripe, like "Not focused". This may only be
      // noticed hours later, so it's logged at the moment time was up, and only
      // counts toward today's 🫑 if that was today.
      const timeUp = s.phase === "pack" ? s.phaseStart : s.endsAt;
      const sameDay = new Date(timeUp).toDateString() === s.day;
      const entry = this._logEntry(s, timeUp, this.constants.UNRIPE, " unconfirmed");
      this._goIdle();
      this._set({ unripeToday: (s.unripeToday || 0) + (sameDay ? 1 : 0), pendingLogs: this._pendingWith(app, [entry]) });
      await this._alone(this._persist(app));
      this._notify(app, `${this.constants.UNRIPE} The pomodoro that ended at ${this._clock(timeUp)} wasn't confirmed within ` +
        `${Math.round(cfg.packMs / 60000)} minutes, so it was logged as unripe and doesn't count.`);
      await this._writeLogs(app, entry.id);
    } else if (s.phase === "break") {
      this._goIdle();
      await this._persist(app);
      const taskUUID = s.task && s.task.uuid;
      const actions = s.task ? [{ label: "One more (same task)", value: "again" }] : [];
      this._notify(app, "☕ Break's over!", { actions }, async choice => {
        if (choice !== "again") return;
        await this._reconcile(app);
        // Only if nothing else was started (and dropped) on another task since.
        if ((this._state.task && this._state.task.uuid) === taskUUID) return this._again(app);
      });
    }
    return this._state;
  },

  async _startByUUID(app, uuid, openSidebar = true) {
    const task = uuid ? await app.getTask(uuid) : null;
    if (!task) {
      this._notify(app, "Couldn't find that task. It may have been deleted.");
      return;
    }
    await this._startWithConfirm(app, this._taskRef({ ...task, uuid }), openSidebar);
  },

  async _startWithConfirm(app, task, openSidebar = true) {
    const s = await this._reconcile(app);
    if (s.phase === "work" || s.phase === "pack") {
      const choice = await app.alert("A pomodoro is already running. Discard it and start this task instead?", {
        primaryAction: { label: "Keep current" },
        actions: [{ label: "Discard and start", value: "replace" }],
      });
      if (choice !== "replace") {
        if (openSidebar) await this._openTimer(app);
        return;
      }
      // Only discard the pomodoro the question was about. If it changed meanwhile, start over.
      await this._reconcile(app);
      if (this._state.pomoId !== s.pomoId) return this._startWithConfirm(app, task, openSidebar);
    }
    await this._start(app, task, openSidebar);
  },

  async _start(app, task, openSidebar = true) {
    const cfg = this._config(app);
    const now = this._now();
    const pomoId = `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this._set({ phase: "work", pomoId, pomoStart: now, phaseStart: now, endsAt: now + cfg.workMs, pausedRemaining: null, task });
    await this._persist(app);

    if (openSidebar && !(await this._openTimer(app))) {
      this._notify(app, `🍅 Started! Ends at ${this._clock(now + cfg.workMs)}. ` +
        `Come back to confirm by ${this._clock(now + cfg.workMs + cfg.packMs)}, or this pomodoro will be logged as unripe ${this.constants.UNRIPE}.`);
    }
  },

  // Next pomodoro on the same task, from idle or during a break (ending it early).
  async _again(app, openSidebar = true) {
    const s = this._state;
    if ((s.phase !== "idle" && s.phase !== "break") || !s.task) return;
    // The task may have been checked off, dismissed, deleted or renamed since.
    const task = await app.getTask(s.task.uuid);
    if (this._load(app) !== s) return; // the state moved on meanwhile (here or on another device)
    if (!task || task.completedAt || task.dismissedAt) {
      this._set({ task: null });
      await this._persist(app);
      this._notify(app, "That task was checked off, dismissed or deleted, so there's nothing to continue.");
      return;
    }
    await this._start(app, this._taskRef({ ...task, uuid: s.task.uuid }), openSidebar);
  },

  // "Pomodoro done ✓": the pomodoro counts, the task carries on.
  async _pack(app) {
    if (this._state.phase === "pack") await this._alone(this._complete(app, false));
  },

  // "Task done ✓": the pomodoro counts (even if cut short) and the task gets checked off.
  async _finish(app) {
    const phase = this._state.phase;
    if (phase === "work" || phase === "pack") await this._alone(this._complete(app, true));
  },

  // Callers check the phase right before calling; the state change below runs
  // before the first await, so a pomodoro can't be settled twice.
  async _complete(app, taskDone) {
    const s = this._state;
    const cfg = this._config(app);
    const now = this._now();
    const entry = this._logEntry(s, now, this.constants.TOMATO, "");
    const doneToday = s.doneToday + 1;
    const breakMs = doneToday % cfg.longEvery === 0 ? cfg.longMs : cfg.shortMs;
    const counts = Object.assign({}, s.counts);
    const count = this._count(s.task && s.task.uuid) + 1;
    if (s.task) {
      if (taskDone) delete counts[s.task.uuid];
      else counts[s.task.uuid] = count;
    }
    this._set({
      phase: "break", pomoStart: null, phaseStart: now, endsAt: now + breakMs, pausedRemaining: null,
      task: taskDone ? null : s.task, counts, doneToday, pendingLogs: this._pendingWith(app, [entry]),
    });
    if (!(await this._persist(app, s))) return;

    const checkedOff = taskDone && await this._completeTask(app, s.task, now);
    // The line gets its ✅ only once the task really is checked off.
    if (checkedOff) this._set({ pendingLogs: this._state.pendingLogs.map(e => e.id === entry.id ? { ...e, line: `${e.line} ✅` } : e) });
    if (taskDone && !checkedOff && s.task) await this._keepUnfinishedTask(app, s.task, count, now);
    await this._writeLogs(app, entry.id);
    if (!taskDone) this._splitHint(app, cfg, count);
  },

  // Checking the task off failed: the pomodoro still counts, but the task stays
  // the current one with its count, so "One more" works and nothing claims it's done.
  async _keepUnfinishedTask(app, task, count, breakStart) {
    const s = this._state;
    // Leave it alone if the state moved on (e.g. another device) while we waited.
    if (s.phase !== "break" || s.phaseStart !== breakStart || s.task) return;
    this._set({ task, counts: Object.assign({}, s.counts, { [task.uuid]: count }) });
    await this._persist(app);
  },

  // "Not focused 🫑": the pomodoro is logged as unripe, but doesn't count toward
  // today's pomodoros, the task's count or the long-break cycle, and earns no
  // break. The task is kept, so "One more" can retry it right away.
  async _unripe(app) {
    const s = this._state;
    if (s.phase !== "work" && s.phase !== "pack") return;
    const entry = this._logEntry(s, this._now(), this.constants.UNRIPE, " unfocused");
    // Settle before the first await, so the pomodoro can't be settled twice.
    this._goIdle();
    this._set({ unripeToday: (s.unripeToday || 0) + 1, pendingLogs: this._pendingWith(app, [entry]) });
    if (await this._persist(app, s)) await this._writeLogs(app, entry.id);
  },

  // Minutes worked on the current pomodoro, excluding pauses and waiting for confirmation (at least 1).
  _workedMinutes(s, now) {
    // While paused, the clock stopped at endsAt - pausedRemaining; once time is up, at phaseStart.
    const workedUntil = s.pausedRemaining != null ? s.endsAt - s.pausedRemaining : s.phase === "pack" ? s.phaseStart : now;
    return Math.max(1, Math.round((workedUntil - s.pomoStart) / 60000));
  },

  async _extend(app) {
    const s = this._state;
    if (s.phase !== "pack") return;
    const now = this._now();
    // Waiting for confirmation isn't work: shift the start forward by the time since time was up.
    this._set({ phase: "work", pomoStart: s.pomoStart + now - s.phaseStart, phaseStart: now, endsAt: now + this.constants.EXTEND_MINUTES * 60000 });
    await this._persist(app);
  },

  async _pause(app) {
    const s = this._state;
    if ((s.phase !== "work" && s.phase !== "break") || s.pausedRemaining != null) return;
    this._set({ pausedRemaining: Math.max(0, s.endsAt - this._now()) });
    await this._persist(app);
  },

  async _resume(app) {
    const s = this._state;
    if (s.pausedRemaining == null) return;
    // Shift the phase forward by however long it sat paused.
    const shift = this._now() + s.pausedRemaining - s.endsAt;
    this._set({
      endsAt: s.endsAt + shift,
      phaseStart: s.phaseStart + shift,
      pomoStart: s.pomoStart == null ? null : s.pomoStart + shift,
      pausedRemaining: null,
    });
    await this._persist(app);
  },

  // Work/pack: discard this pomodoro without logging. Break: end it early.
  async _stop(app) {
    if (this._state.phase === "idle") return;
    this._goIdle();
    await this._persist(app);
  },

  // ===========================================================================
  // Logging
  // ===========================================================================

  // The Daily Jot line for the pomodoro in `s` (the state before settling it), as of `at`.
  // It goes to the Daily Jot of the day time was up, so confirming just after midnight and
  // settling as unconfirmed (maybe on another device) both look in the same note.
  // Settling saves it in pendingLogs, together with the new state, and then writes it, so it
  // isn't lost if writing fails or the plugin stops in between. Once written, it ends with
  // the pomodoro's id, which keeps it from being written twice.
  _logEntry(s, at, marker, suffix) {
    const taskPart = s.task
      ? ` ${s.task.text}${s.task.noteUUID ? ` ([note](https://www.amplenote.com/notes/${s.task.noteUUID}))` : ""}`
      : "";
    return { id: s.pomoId, at: s.phase === "pack" ? s.phaseStart : at, line: `- ${this._clock(at)} ${marker}${taskPart} ${this._workedMinutes(s, at)}m${suffix}` };
  },

  async _writeLog(app, { id, at, line: text }) {
    const line = `${text} · ${id}`;
    // The Daily Jot may not exist yet (nobody has opened it that day). The note
    // interface still works then, and creates the note on the first write, so
    // go through it rather than through jot.uuid, which a future note doesn't have.
    const jot = await app.notes.dailyJot(Math.floor(at / 1000));
    if (!jot) throw new Error("Daily Jot not found");
    const content = await jot.content();
    // Already there (written before, maybe by another device), even if its text was edited since.
    if (content.split("\n").some(other => other.trimEnd().endsWith(` · ${id}`))) return;

    // Only touch the log section if this parser and Amplenote agree where it is (or that there's
    // none), and that there's only one; never guess.
    const { position, duplicate, body } = this._findSection(content, this.constants.LOG_HEADING);
    if (content.trim()) {
      const headings = (await jot.sections()).filter(section => section.heading).map(section => section.heading.text);
      if (duplicate || headings.indexOf(this.constants.LOG_HEADING) !== position || headings.lastIndexOf(this.constants.LOG_HEADING) !== position) {
        throw new Error(`couldn't tell which "${this.constants.LOG_HEADING}" section to add to; merge them, or make the heading plain text`);
      }
    }
    // replaceContent returns false when Amplenote doesn't find the section: add one rather than lose the line.
    const merged = body && body.trim() ? `${body.trimEnd()}\n${line}` : line;
    if (body != null && (await jot.replaceContent(merged, { section: { heading: { text: this.constants.LOG_HEADING } } })) !== false) return;
    await jot.insertContent(`## ${this.constants.LOG_HEADING}\n${line}\n`, { atEnd: true });
  },

  // The pending log lines plus `entries` (by id), oldest first. Only the latest 20 are kept, so a
  // Daily Jot that stays unwritable can't make the saved state grow without end.
  _pendingWith(app, entries) {
    const pending = this._state.pendingLogs.concat(entries.filter(entry => !this._state.pendingLogs.some(other => other.id === entry.id)))
      .sort((a, b) => a.at - b.at);
    const dropped = pending.splice(0, pending.length - 20);
    if (dropped.length) this._notify(app, `🍅 ${dropped.length} unwritten Daily Jot line(s) from ${new Date(dropped[0].at).toDateString()} on were dropped.`);
    return pending;
  },

  // Writes the pending log lines one by one: one that fails stays pending without holding up the
  // others. A just-settled pomodoro's line (`newId`) is written right away, and the user is told if
  // it can't be; the others are retried at most once a minute.
  async _writeLogs(app, newId) {
    const due = this._now() >= (this._retryAt || 0);
    const todo = this._state.pendingLogs.filter(entry => due || entry.id === newId);
    if (this._writing || !todo.length) return;
    this._writing = true;
    const written = [];
    for (const entry of todo) {
      try {
        await this._writeLog(app, entry);
        written.push(entry.id);
      } catch (error) {
        console.error("AmplePomo: failed to log to Daily Jot", error);
        this._retryAt = this._now() + 60000;
        if (entry.id === newId) {
          this._notify(app, `🍅 Couldn't write to the Daily Jot of ${new Date(entry.at).toDateString()} (${error.message}). ` +
            "The line is kept, and AmplePomo will try again.");
        }
      }
    }
    this._writing = false;
    // Go on from the newest state, which may have been saved meanwhile (here or on another device),
    // and save it only if lines were written.
    const pending = this._load(app).pendingLogs.filter(entry => !written.includes(entry.id));
    if (pending.length < this._state.pendingLogs.length) {
      this._set({ pendingLogs: pending });
      await this._persist(app);
    }
  },

  // Finds the section whose heading reads `heading` (as plain text, without links or paired formatting):
  // its body, its heading's position among all headings (-1 if there's none), and whether another
  // heading reads the same. As in Amplenote, a section ends at the next heading of any level or at a
  // horizontal rule, and lines in a fenced code block (closed only by a matching fence) are neither.
  _findSection(markdown, heading) {
    let fence = null, headings = 0, position = -1, duplicate = false, body = null, lines = null;
    for (const line of (markdown || "").split("\n")) {
      const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      const code = fence || marker;
      if (!fence && marker) fence = marker[1];
      else if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      const match = !code && line.match(/^#{1,6}\s+(.*?)\s*$/);
      if (match || (!code && /^ {0,3}([-*_])( *\1){2,} *$/.test(line))) {
        lines = null;
        if (match && match[1].replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/(\*\*|__|~~|\*|_|`)(.+?)\1/g, "$2") === heading) {
          if (position >= 0) duplicate = true;
          else [position, lines] = [headings, body = []];
        }
        if (match) headings++;
      } else if (lines) {
        lines.push(line);
      }
    }
    return { position, duplicate, body: body && body.join("\n") };
  },

  // Checks the task off in Amplenote. The task text itself is left alone.
  // Returns whether it worked; on failure, tells the user the task is still open.
  async _completeTask(app, task, now) {
    if (!task) return true;
    try {
      const ok = await app.updateTask(task.uuid, { completedAt: Math.floor(now / 1000) });
      if (ok === false) throw new Error("Amplenote didn't accept the change");
      return true;
    } catch (error) {
      console.error("AmplePomo: failed to complete task", error);
      this._notify(app, `🍅 The pomodoro counts, but the task couldn't be checked off (${error.message}). ` +
        "It's still open: check it off in Amplenote.");
      return false;
    }
  },

  _splitHint(app, cfg, count) {
    if (count >= cfg.splitEvery && count % cfg.splitEvery === 0) {
      const hours = Math.round(count * cfg.workMinutes / 6) / 10;
      this._notify(app, `This task has had ${count} ${this.constants.TOMATO} (about ${hours} h). Split it into smaller tasks?`);
    }
  },

  _count(uuid) {
    return (uuid && this._state.counts[uuid]) || 0;
  },

  // ===========================================================================
  // Helpers
  // ===========================================================================

  _taskRef(task) {
    return { uuid: task.uuid, noteUUID: task.noteUUID || null, text: this._plainText(task.content) };
  },

  // First line of a task's markdown, without links, formatting or trailing tomatoes.
  _plainText(content) {
    return (content || "")
      .split("\n")[0]
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__|~~|`)/g, "")
      .replace(new RegExp(`(\\s*${this.constants.TOMATO})+\\s*$`), "")
      .trim();
  },

  // Unfinished tasks whose start time falls on today, across all task domains, by start time;
  // null if they couldn't be looked up.
  async _todayTasks(app) {
    try {
      const dayStart = new Date(this._now());
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);
      const from = dayStart.getTime() / 1000, to = dayEnd.getTime() / 1000;

      // Domains overlap (one often covers every note): skip a domain whose notes are all in larger ones.
      const seen = new Set();
      const domains = ((await app.getTaskDomains()) || [])
        .sort((a, b) => (b.notes || []).length - (a.notes || []).length)
        .filter(domain => {
          const notes = (domain.notes || []).map(note => note.uuid);
          const covered = notes.length > 0 && notes.every(uuid => seen.has(uuid));
          notes.forEach(uuid => seen.add(uuid));
          return !covered;
        });
      const lists = await Promise.all(domains.map(domain => app.getTaskDomainTasks(domain.uuid)));
      const byUUID = new Map();
      lists.forEach(tasks => (tasks || []).forEach(task => {
        if (!task.completedAt && !task.dismissedAt && task.startAt >= from && task.startAt < to) {
          byUUID.set(task.uuid, task);
        }
      }));
      return [...byUUID.values()]
        .sort((a, b) => a.startAt - b.startAt)
        .map(task => ({
          uuid: task.uuid,
          text: this._plainText(task.content),
          startAt: task.startAt * 1000,
          tomatoes: this._count(task.uuid),
        }));
    } catch (error) {
      console.error("AmplePomo: failed to list today's tasks", error);
      return null;
    }
  },

  async _openTimer(app) {
    return app.openSidebarEmbed(0.6);
  },

  // Fire-and-forget alert so that a pending dialog never blocks the caller.
  _notify(app, message, options, onChoice) {
    Promise.resolve(app.alert(message, options || {}))
      .then(choice => onChoice && onChoice(choice))
      .catch(error => console.error("AmplePomo:", error));
  },

  _clock(ms) {
    return new Date(ms).toTimeString().slice(0, 5);
  },

  // The latest pomodoro's id, marked during its break, so the pomodoro's own pause or stop can't act
  // on the break. (Saves from before ids were kept after a pomodoro have none: updatedAt stands in.)
  _token(s) {
    return `${s.phase === "break" ? "break:" : ""}${s.pomoId || s.updatedAt}`;
  },

  _view(app, s) {
    return {
      token: this._token(s),
      phase: s.phase,
      phaseStart: s.phaseStart,
      endsAt: s.endsAt,
      pausedRemaining: s.pausedRemaining,
      taskText: s.task ? s.task.text : null,
      taskCount: this._count(s.task && s.task.uuid),
      doneToday: s.doneToday,
      unripeToday: s.unripeToday || 0,
      longBreak: s.phase === "break" && s.doneToday > 0 && s.doneToday % this._config(app).longEvery === 0,
    };
  },

  // ===========================================================================
  // Sidebar UI
  // ===========================================================================

  _html(view, dark) {
    const initial = JSON.stringify(view).replace(/</g, "\\u003c");
    const colors = dark
      ? { bg: "#1e1f24", fg: "#e8e8ea", muted: "#9a9ca5", track: "#34363d", work: "#ff6b5b", pack: "#ffb020", break: "#3fb68b", btn: "#2b2d33", "btn-border": "#41444c" }
      : { bg: "#ffffff", fg: "#1f2328", muted: "#6b7079", track: "#e8e9ec", work: "#e5483a", pack: "#d98a00", break: "#23966b", btn: "#f4f5f7", "btn-border": "#d9dbe0" };
    const palette = Object.keys(colors).map(key => `--${key}:${colors[key]};`).join("");

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  :root { ${palette} --accent: var(--work); }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: var(--bg); color: var(--fg);
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    padding: 24px 16px; text-align: center;
  }
  body[data-phase="pack"] { --accent: var(--pack); }
  body[data-phase="break"] { --accent: var(--break); }
  body[data-phase="idle"] { --accent: var(--muted); }
  .label { font-size: 15px; font-weight: 600; color: var(--accent); margin-bottom: 6px; }
  .task { font-size: 14px; color: var(--muted); min-height: 1.4em; margin-bottom: 18px; word-break: break-word; }
  .ring { position: relative; width: 200px; height: 200px; margin: 0 auto 20px; }
  .ring svg { transform: rotate(-90deg); }
  .ring circle { fill: none; stroke-width: 10; }
  .ring .track { stroke: var(--track); }
  .ring .bar { stroke: var(--accent); stroke-linecap: round; transition: stroke-dashoffset 1s linear; }
  .time {
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
    font-size: 44px; font-weight: 700; font-variant-numeric: tabular-nums;
  }
  body[data-phase="pack"] .time { animation: blink 1.2s ease-in-out infinite; }
  @keyframes blink { 50% { opacity: .35; } }
  @media (prefers-reduced-motion: reduce) { body[data-phase="pack"] .time { animation: none; } .ring .bar { transition: none; } }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-bottom: 20px; }
  button {
    font: inherit; font-size: 14px; padding: 8px 16px; border-radius: 999px; cursor: pointer;
    background: var(--btn); color: var(--fg); border: 1px solid var(--btn-border);
  }
  button.primary { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
  .hint, .today { font-size: 13px; color: var(--muted); }
  .pip { margin-top: 14px; }
  .pip button { font-size: 13px; padding: 5px 14px; }
  .pip-msg { font-size: 12px; color: var(--muted); margin-top: 6px; min-height: 1em; }
  .list { text-align: left; margin-top: 24px; border-top: 1px solid var(--btn-border); padding-top: 14px; }
  .list[hidden] { display: none; }
  .list-head { display: flex; justify-content: space-between; align-items: center; font-size: 13px; font-weight: 600; color: var(--muted); margin-bottom: 8px; }
  .list-head button { padding: 2px 10px; font-size: 13px; }
  .row {
    display: flex; gap: 10px; align-items: baseline; width: 100%; text-align: left;
    border-radius: 8px; padding: 8px 10px; margin-bottom: 4px; background: none; border: 1px solid transparent;
  }
  .row:hover { background: var(--btn); border-color: var(--btn-border); }
  .row .at, .row .count { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; flex: none; }
  .row .text { flex: 1; word-break: break-word; }
  .empty { font-size: 13px; color: var(--muted); padding: 4px 10px; }
</style>
</head>
<body>
  <div class="label" id="label" aria-live="polite"></div>
  <div class="task" id="task"></div>
  <div class="ring">
    <svg width="200" height="200">
      <circle class="track" cx="100" cy="100" r="88"/>
      <circle class="bar" id="bar" cx="100" cy="100" r="88"/>
    </svg>
    <div class="time" id="time" role="timer"></div>
  </div>
  <div class="controls" id="controls"></div>
  <div class="today" id="today"></div>
  <div class="pip">
    <button data-action="pip" title="Show an always-on-top mini window you can see from other apps">⧉ Floating timer</button>
    <div class="pip-msg" id="pipMsg"></div>
  </div>
  <div class="list" id="list" hidden>
    <div class="list-head"><span>Today's scheduled tasks</span><button data-action="refresh" title="Refresh">↻</button></div>
    <div id="tasks"></div>
  </div>
<script>
  var state = ${initial};
  var COLORS = ${JSON.stringify(colors)};
  var EXTEND = ${this.constants.EXTEND_MINUTES};
  var UNRIPE = ${JSON.stringify(this.constants.UNRIPE)};
  var CIRCUMFERENCE = 2 * Math.PI * 88;
  var syncing = false, lastSync = Date.now(), lastDing = 0, lastTasksLoad = 0;
  var controlsKey = null, tasks = null;
  var pip = { canvas: null, video: null };

  function byId(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function format(ms) { var s = Math.ceil(ms / 1000); return pad(Math.floor(s / 60)) + ":" + pad(s % 60); }
  function clock(ms) { var d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function paused() { return state.pausedRemaining != null; }

  function remaining() {
    if (paused()) return state.pausedRemaining;
    return state.endsAt ? Math.max(0, state.endsAt - Date.now()) : 0;
  }

  function progress() {
    var length = state.endsAt && state.phaseStart ? state.endsAt - state.phaseStart : 0;
    return length > 0 ? remaining() / length : 0;
  }

  // During a break, or idle after one, the next pomodoro on the same task is one press away.
  function canContinue() {
    return (state.phase === "break" || state.phase === "idle") && !!state.taskText;
  }

  function label() {
    if (state.phase === "work") return paused() ? "⏸ Paused" : "🍅 Focus";
    if (state.phase === "pack") return "✋ Time's up: confirm";
    if (state.phase === "break") return state.longBreak ? "☕ Long break" : "☕ Break";
    return "Ready";
  }

  // Which task, and how many pomodoros it has had, for the current phase.
  function taskLine() {
    var text = state.taskText, n = state.taskCount;
    if (state.phase === "work" || state.phase === "pack") return text ? text + " · #" + (n + 1) : "";
    if (state.phase === "break") return text ? "Just finished #" + n + ": " + text : "Task done ✅";
    return text ? "Last: " + text + " (" + n + " done)" : "";
  }

  // [action, label, primary?]
  function buttons() {
    if (state.phase === "work") {
      return [[paused() ? "resume" : "pause", paused() ? "▶ Resume" : "⏸ Pause", true], ["finish", "✓ Task done"], ["unripe", UNRIPE + " Not focused"], ["stop", "■ Discard"]];
    }
    if (state.phase === "pack") {
      return [["pack", "Pomodoro done ✓", true], ["finish", "Task done too ✓"], ["extend", "+" + EXTEND + " min"], ["unripe", UNRIPE + " Not focused"]];
    }
    if (state.phase === "break") {
      return state.taskText ? [["again", "▶ Continue task", true], ["stop", "⏭ End break"]] : [["stop", "⏭ End break", true]];
    }
    return state.taskText ? [["again", "🍅 One more (same task)", true]] : [];
  }

  function todayLine() {
    return "Today 🍅 × " + state.doneToday + (state.unripeToday ? " · " + UNRIPE + " × " + state.unripeToday : "");
  }

  function element(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

  function renderControls() {
    var key = state.phase + "|" + paused() + "|" + state.taskText;
    if (key === controlsKey) return;
    controlsKey = key;
    var box = byId("controls");
    box.innerHTML = "";
    buttons().forEach(function(b) {
      var el = element("button", b[2] ? "primary" : "", b[1]);
      el.dataset.action = b[0];
      box.appendChild(el);
    });
    var idle = state.phase === "idle";
    byId("list").hidden = !idle;
    if (idle) {
      box.appendChild(element("div", "hint", "Pick a task below, or use \\"🍅 Start Pomodoro\\" in any task's ! menu"));
      loadTasks();
    }
  }

  function renderTasks() {
    var box = byId("tasks");
    box.innerHTML = "";
    if (!tasks) return;
    if (!tasks.length) box.appendChild(element("div", "empty", "No tasks scheduled for today"));
    tasks.forEach(function(t) {
      var row = element("button", "row");
      row.dataset.action = "start";
      row.dataset.arg = t.uuid;
      row.title = "Start a pomodoro on this task";
      row.appendChild(element("span", "at", clock(t.startAt)));
      row.appendChild(element("span", "text", t.text));
      row.appendChild(element("span", "count", t.tomatoes ? "🍅×" + t.tomatoes : ""));
      box.appendChild(row);
    });
  }

  function loadTasks() {
    lastTasksLoad = Date.now();
    window.callAmplenotePlugin("tasks").then(function(list) {
      tasks = list;
      renderTasks();
      if (!list) byId("tasks").appendChild(element("div", "empty", "Couldn't load today's tasks"));
    }).catch(function(e) { console.error(e); });
  }

  function render() {
    document.body.dataset.phase = state.phase;
    // Only touch the label when it changes, so screen readers announce phase changes, not ticks.
    if (byId("label").textContent !== label()) byId("label").textContent = label();
    byId("task").textContent = taskLine();
    byId("time").textContent = state.phase === "idle" ? "--:--" : format(remaining());
    byId("bar").style.strokeDashoffset = CIRCUMFERENCE * (1 - progress());
    byId("today").textContent = todayLine();
    renderControls();
    drawPip();
  }

  // Audio may only start after a user gesture, so every click creates or resumes the context.
  // (Started from a task's ! menu, the first chime may stay silent until the sidebar is clicked.)
  function audio() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!audio.ctx && Ctx) audio.ctx = new Ctx();
    if (audio.ctx && audio.ctx.state === "suspended") audio.ctx.resume().catch(function() {});
    return audio.ctx;
  }

  function ding() {
    try {
      var ctx = audio();
      if (!ctx) return;
      [0, 0.35].forEach(function(offset) {
        var t = ctx.currentTime + offset;
        var osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 1);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 1.1);
      });
    } catch (e) {}
  }

  function apply(next) {
    if (!next) return;
    var previous = state.phase;
    state = next;
    if (previous !== "pack" && state.phase === "pack") { lastDing = Date.now(); ding(); }
    if (previous === "break" && state.phase === "idle") ding();
    render();
    updateMediaSession();
  }

  function call(action, arg) {
    lastSync = Date.now();
    // Commands carry the pomodoro they're meant for (see onEmbedCall).
    return window.callAmplenotePlugin(action, arg || state.token).then(apply).catch(function(e) { console.error(e); });
  }

  function sync() {
    if (syncing) return;
    syncing = true;
    call("state").then(function() { syncing = false; });
  }

  // ---------------------------------------------------------------------------
  // Floating timer: the timer is drawn on a canvas, streamed into a muted
  // <video>, and that video is shown picture-in-picture (always on top). The
  // window only has the browser's media buttons, so they are mapped to actions.
  // ---------------------------------------------------------------------------

  function fitText(g, text, maxWidth) {
    if (g.measureText(text).width <= maxWidth) return text;
    while (text.length > 1 && g.measureText(text + "…").width > maxWidth) text = text.slice(0, -1);
    return text + "…";
  }

  function drawPip() {
    if (!pip.canvas) return;
    var g = pip.canvas.getContext("2d"), w = pip.canvas.width, h = pip.canvas.height;
    var font = 'system-ui, -apple-system, "Segoe UI", sans-serif';
    var color = { work: COLORS.work, pack: COLORS.pack, "break": COLORS["break"] }[state.phase] || COLORS.muted;
    var flash = state.phase === "pack" && !matchMedia("(prefers-reduced-motion: reduce)").matches && Math.floor(Date.now() / 1000) % 2 === 0;
    var fg = flash ? "#fff" : COLORS.fg, muted = flash ? "#fff" : COLORS.muted;
    g.fillStyle = flash ? color : COLORS.bg;
    g.fillRect(0, 0, w, h);

    g.textAlign = "left";
    g.textBaseline = "top";
    g.fillStyle = flash ? "#fff" : color;
    g.font = "600 24px " + font;
    g.fillText(label(), 24, 20);

    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = fg;
    g.font = "700 110px " + font;
    g.fillText(state.phase === "idle" ? "--:--" : format(remaining()), w / 2, h / 2 + 4);

    var bottom, strong = state.phase === "pack";
    if (strong) bottom = "⏯ or ▷| done    |◁ +" + EXTEND + " min";
    else if (canContinue()) bottom = "⏯ Continue: " + state.taskText + " (#" + (state.taskCount + 1) + ")";
    else bottom = state.phase === "idle" ? todayLine() : taskLine();
    g.textBaseline = "alphabetic";
    g.fillStyle = strong ? fg : muted;
    g.font = (strong ? "600 22px " : "20px ") + font;
    g.fillText(fitText(g, bottom, w - 40), w / 2, h - 28);

    g.fillStyle = flash ? "rgba(255,255,255,.35)" : COLORS.track;
    g.fillRect(0, h - 8, w, 8);
    g.fillStyle = flash ? "#fff" : color;
    g.fillRect(0, h - 8, w * progress(), 8);
  }

  // The big play/pause button: confirm when time's up, continue the task between
  // pomodoros, otherwise pause/resume.
  function centerAction() {
    if (state.phase === "pack") return "pack";
    if (canContinue()) return "again";
    return paused() ? "resume" : "pause";
  }

  function updateMediaSession() {
    var ms = navigator.mediaSession;
    if (!ms || !pip.video) return;
    try {
      ms.metadata = new MediaMetadata({ title: label(), artist: state.taskText || "AmplePomo" });
      ms.playbackState = paused() ? "paused" : "playing";
      ms.setActionHandler("play", function() { call(centerAction()); });
      ms.setActionHandler("pause", function() { call(centerAction()); });
      ms.setActionHandler("nexttrack", state.phase === "pack" ? function() { call("pack"); } : null);
      ms.setActionHandler("previoustrack", state.phase === "pack" ? function() { call("extend"); } : null);
    } catch (e) {}
  }

  function setupPip() {
    if (pip.video) return true;
    if (!document.pictureInPictureEnabled || !HTMLCanvasElement.prototype.captureStream) return false;
    pip.canvas = element("canvas");
    pip.canvas.width = 480;
    pip.canvas.height = 270;
    drawPip();
    pip.video = element("video");
    pip.video.muted = true;
    pip.video.playsInline = true;
    pip.video.srcObject = pip.canvas.captureStream(4);
    pip.video.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;";
    document.body.appendChild(pip.video);
    pip.video.play().catch(function() {});
    pip.video.addEventListener("leavepictureinpicture", closePip);
    pip.video.addEventListener("error", closePip);
    return true;
  }

  // When the window closes or can't open: stop the stream and the redrawing. The next click sets them up again.
  function closePip() {
    if (!pip.video) return;
    pip.video.srcObject.getTracks().forEach(function(track) { track.stop(); });
    pip.video.remove();
    pip = { canvas: null, video: null };
  }

  function togglePip() {
    var msg = byId("pipMsg");
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(function() {});
      return;
    }
    if (pip.opening) return; // already on its way
    if (!setupPip()) {
      msg.textContent = "Picture-in-picture isn't available here.";
      return;
    }
    pip.opening = true;
    var request = function() {
      pip.video.requestPictureInPicture().then(function() {
        pip.opening = false;
        msg.textContent = "";
        updateMediaSession();
      }).catch(function(e) {
        msg.textContent = "Couldn't open the floating timer: " + (e && e.name) + " " + (e && e.message);
        closePip();
      });
    };
    if (pip.video.readyState >= 1) request();
    else pip.video.addEventListener("loadedmetadata", request, { once: true });
  }

  document.addEventListener("click", function(event) {
    try { audio(); } catch (e) {}
    var el = event.target.closest && event.target.closest("[data-action]");
    if (!el) return;
    if (el.dataset.action === "refresh") loadTasks();
    else if (el.dataset.action === "pip") togglePip();
    else call(el.dataset.action, el.dataset.arg);
  });

  function tick() {
    var now = Date.now();
    if (state.phase === "idle" && now - lastTasksLoad > 300000) loadTasks();
    var due = state.phase !== "idle" && !paused() && state.endsAt && now >= state.endsAt;
    // While waiting for confirmation, sync often so a choice made in the alert shows up right away.
    if (due || now - lastSync > (state.phase === "pack" ? 2000 : 30000)) sync();
    if (state.phase === "pack" && now - lastDing >= 120000) { lastDing = now; ding(); }
    render();
  }

  // Browsers slow timers in background pages down to once a minute; timers in a
  // worker keep their pace, so the floating timer keeps counting.
  function startTicker() {
    var fallback = function() { setInterval(tick, 1000); };
    try {
      var source = "setInterval(function () { postMessage(0); }, 1000);";
      var worker = new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })));
      var alive = false;
      worker.onmessage = function() { alive = true; tick(); };
      worker.onerror = function() { if (!alive) { alive = true; fallback(); } };
      setTimeout(function() { if (!alive) { alive = true; worker.terminate(); fallback(); } }, 3000);
    } catch (e) {
      fallback();
    }
  }

  byId("bar").style.strokeDasharray = CIRCUMFERENCE;
  render();
  startTicker();
</script>
</body>
</html>`;
  },
}

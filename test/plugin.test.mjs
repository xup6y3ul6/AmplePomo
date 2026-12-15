import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../plugin.js", import.meta.url), "utf8");
const MINUTE = 60000;
const T0 = new Date(2026, 10, 23, 9, 0).getTime();
const at = (hours, minutes = 0, dayOffset = 0) => new Date(2026, 10, 23 + dayOffset, hours, minutes).getTime() / 1000;

function setup({ settings = {}, taskContent = "Write report", jot = "# Today\n" } = {}) {
  const plugin = new Function(`return (${source})`)();
  const clock = { now: T0 };
  plugin._now = () => clock.now;

  const task = { uuid: "task-1", noteUUID: "note-1", content: taskContent };
  const tasks = { [task.uuid]: task };
  // Two task domains that overlap, like Amplenote's "Total" and "Work".
  const domains = [{ uuid: "d-total", name: "Total", taskUUIDs: ["task-1"] }, { uuid: "d-work", name: "Work", taskUUIDs: ["task-1"] }];
  const addTask = (fields, domainUUIDs = ["d-total", "d-work"]) => {
    tasks[fields.uuid] = { noteUUID: "note-2", ...fields };
    domains.filter(d => domainUUIDs.includes(d.uuid)).forEach(d => d.taskUUIDs.push(fields.uuid));
  };
  const alerts = [];
  const prompts = [];
  const sidebar = { opened: 0, available: true };
  // jot: null means today's Daily Jot doesn't exist yet.
  const jotNote = { exists: jot != null, content: jot || "" };
  const insert = (markdown, { atEnd } = {}) => {
    jotNote.exists = true;
    jotNote.content = atEnd ? jotNote.content + markdown : markdown + jotNote.content;
  };
  // Like Amplenote: a section runs to the next heading of any level or a horizontal rule,
  // not counting lines in code blocks; headings match without their formatting.
  // (Tricky markdown is tested against fixed sections instead; see jotFixture.)
  const breaksOf = lines => {
    let fenced = false;
    return lines.map(line => {
      if (line.startsWith("```")) fenced = !fenced;
      if (fenced || line.startsWith("```")) return null;
      if (/^#{1,3}\s/.test(line)) return line.replace(/^#+\s+/, "").replace(/\*\*/g, "");
      return /^(---|\*\*\*)$/.test(line) ? "" : null;
    });
  };
  const replaceSection = (markdown, { section }) => {
    const lines = jotNote.content.split("\n");
    const breaks = breaksOf(lines);
    const start = breaks.indexOf(section.heading.text);
    if (start === -1) return false;
    let end = start + 1;
    while (end < lines.length && breaks[end] == null) end++;
    lines.splice(start + 1, end - start - 1, ...markdown.split("\n"));
    jotNote.content = lines.join("\n");
    return true;
  };
  const app = {
    settings: { ...settings },
    context: {},
    alertResponse: null,
    async setSetting(key, value) { this.settings[key] = String(value); },
    async alert(message, options) { alerts.push({ message, options }); return app.alertResponse; },
    async openSidebarEmbed() { sidebar.opened++; return sidebar.available; },
    async getTask(uuid) { return tasks[uuid] ? { ...tasks[uuid] } : null; },
    async updateTask(uuid, updates) { Object.assign(tasks[uuid], updates); return true; },
    promptResponse: null,
    async prompt(message, options) { prompts.push({ message, options }); return app.promptResponse; },
    async getTaskDomains() {
      return domains.map(({ uuid, name, taskUUIDs }) =>
        ({ uuid, name, notes: [...new Set(taskUUIDs.map(id => tasks[id].noteUUID))].map(noteUUID => ({ uuid: noteUUID })) }));
    },
    async getTaskDomainTasks(uuid) {
      const domain = domains.find(d => d.uuid === uuid);
      return domain.taskUUIDs.map(id => ({ ...tasks[id] })).filter(t => !t.completedAt);
    },
    notes: {
      async dailyJot() {
        return {
          uuid: jotNote.exists ? "jot-1" : undefined,
          name: "November 23rd, 2026",
          tags: ["daily-jots"],
          async content() { return jotNote.exists ? jotNote.content : ""; },
          async insertContent(markdown, options) { insert(markdown, options); },
          async replaceContent(markdown, options) { jotNote.exists = true; return replaceSection(markdown, options); },
          async sections() { return breaksOf(jotNote.content.split("\n")).filter(b => b != null).map(text => ({ heading: text ? { text } : null })); },
        };
      },
    },
  };

  const start = () => plugin.taskOption["🍅 Start Pomodoro"].call(plugin, app, { ...task });
  // Like the sidebar, commands carry the current token unless the test gives another argument.
  const embed = (action, arg) => plugin.onEmbedCall(app, action, arg !== undefined ? arg : plugin._state && plugin._token(plugin._state));
  const advance = minutes => { clock.now += minutes * MINUTE; };
  const flush = () => new Promise(resolve => setImmediate(resolve));
  // The Daily Jot without the pomodoro ids that end each log line.
  const jotText = () => jotNote.content.replace(/ · [\w-]+$/gm, "");
  const logLines = () => jotText().split("\n").filter(line => line.startsWith("- "));

  return { plugin, app, clock, task, tasks, addTask, alerts, prompts, sidebar, jotNote, jotText, start, embed, advance, flush, logLines };
}

test("work → pack → done logs to the Daily Jot, marks the task and starts a short break", async () => {
  const t = setup();
  await t.start();
  assert.equal(t.sidebar.opened, 1);
  assert.equal((await t.embed("state")).phase, "work");

  t.advance(25);
  assert.equal((await t.embed("state")).phase, "pack");
  assert.match(t.alerts.at(-1).message, /Time's up/);

  t.advance(1);
  const view = await t.embed("pack");
  assert.equal(view.phase, "break");
  assert.equal(view.doneToday, 1);
  assert.equal(view.endsAt - view.phaseStart, 5 * MINUTE);
  assert.equal(t.tasks["task-1"].content, "Write report");
  assert.equal(view.taskCount, 1);
  assert.deepEqual(t.logLines(), [
    "- 09:26 🍅 Write report ([note](https://www.amplenote.com/notes/note-1)) 25m",
  ]);
  assert.match(t.jotNote.content, /## Pomodoro Log\n- 09:26/);
});

test("break end returns to idle and offers another round on the same task", async () => {
  const t = setup();
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  t.advance(5);
  const view = await t.embed("state");
  assert.equal(view.phase, "idle");
  assert.equal(view.taskText, "Write report");
  assert.equal(t.alerts.at(-1).options.actions[0].value, "again");

  const again = await t.embed("again");
  assert.equal(again.phase, "work");
  assert.equal(again.taskText, "Write report");
});

test("extending by 5 minutes counts toward the logged minutes", async () => {
  const t = setup();
  await t.start();
  t.advance(25);
  await t.embed("state");
  const extended = await t.embed("extend");
  assert.equal(extended.phase, "work");
  assert.equal(extended.endsAt - extended.phaseStart, 5 * MINUTE);

  t.advance(5);
  assert.equal((await t.embed("state")).phase, "pack");
  await t.embed("pack");
  assert.match(t.logLines()[0], / 30m$/);
});

test("time spent waiting for confirmation isn't logged as worked", async () => {
  for (const [action, minutes] of [["pack", 25], ["unripe", 25], ["extend", 30]]) {
    const t = setup();
    await t.start();
    t.advance(25);
    await t.embed("state");
    t.advance(9);
    await t.embed(action);
    if (action === "extend") {
      t.advance(5);
      await t.embed("state");
      t.advance(3);
      await t.embed("pack");
    }
    assert.match(t.logLines()[0], new RegExp(` ${minutes}m( unfocused)?$`), action);
  }
});

test("pack and extend can be chosen from the alert", async () => {
  const t = setup();
  await t.start();
  t.app.alertResponse = -1; // the alert's primary button
  t.advance(25);
  await t.embed("state");
  await t.flush();
  assert.equal(t.plugin._state.phase, "break");
  assert.equal(t.logLines().length, 1);
});

test("not confirming within the confirmation window logs the pomodoro as unripe", async () => {
  const t = setup();
  await t.start();
  t.advance(25);
  await t.embed("state");
  t.advance(10);
  const view = await t.embed("state");
  await t.flush();
  assert.equal(view.phase, "idle");
  assert.equal(view.doneToday, 0);
  assert.equal(view.unripeToday, 1);
  assert.equal(view.taskText, "Write report"); // kept, so "One more" can retry it
  assert.match(t.alerts.at(-1).message, /ended at 09:25 wasn't confirmed within 10 minutes/);
  assert.deepEqual(t.logLines(), [
    "- 09:25 🫑 Write report ([note](https://www.amplenote.com/notes/note-1)) 25m unconfirmed",
  ]);

  await t.embed("pack");
  assert.equal(t.logLines().length, 1);
  assert.equal(t.plugin._count("task-1"), 0);
  assert.equal(t.tasks["task-1"].completedAt, undefined);
});

test("a pomodoro whose confirmation window passed while nobody looked is logged without a pack prompt", async () => {
  const t = setup();
  await t.start();
  t.advance(40);
  await t.plugin.onNavigate(t.app);
  await t.flush();
  assert.equal(t.plugin._state.phase, "idle");
  assert.equal(t.alerts.length, 1);
  assert.match(t.alerts[0].message, /wasn't confirmed/);
  assert.equal(t.logLines().length, 1);
  assert.match(t.logLines()[0], /^- 09:25 🫑 .* 25m unconfirmed$/);
});

test("an extended pomodoro that isn't confirmed logs the extra minutes", async () => {
  const t = setup();
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("extend");
  t.advance(60);
  await t.embed("state");
  await t.flush();
  assert.match(t.logLines()[0], /^- 09:30 🫑 .* 30m unconfirmed$/);
});

test("an unconfirmed pomodoro noticed the next day goes to that day's jot, not today's 🫑 count", async () => {
  const t = setup();
  const days = [];
  const dailyJot = t.app.notes.dailyJot;
  t.app.notes.dailyJot = timestamp => { days.push(timestamp); return dailyJot(timestamp); };
  await t.start();
  t.advance(24 * 60);
  const view = await t.embed("state");
  await t.flush();
  assert.equal(view.phase, "idle");
  assert.equal(view.unripeToday, 0);
  assert.deepEqual(days, [at(9, 25)]);
  assert.match(t.logLines()[0], /^- 09:25 🫑 .* 25m unconfirmed$/);
});

test("confirming twice only logs once", async () => {
  const t = setup();
  await t.start();
  t.advance(25);
  await t.embed("state");
  await Promise.all([t.embed("pack"), t.embed("pack")]);
  assert.equal(t.logLines().length, 1);
  assert.equal(t.plugin._state.doneToday, 1);
});

test("reconcile is idempotent", async () => {
  const t = setup();
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("state");
  assert.equal(t.alerts.length, 1);
  assert.equal(t.plugin._state.phase, "pack");
});

test("every 4th pomodoro gets a long break", async () => {
  const t = setup();
  for (let i = 1; i <= 4; i++) {
    await t.start();
    t.advance(25);
    await t.embed("state");
    const view = await t.embed("pack");
    const breakMinutes = (view.endsAt - view.phaseStart) / MINUTE;
    assert.equal(breakMinutes, i === 4 ? 15 : 5);
    assert.equal(view.longBreak, i === 4);
    await t.embed("stop");
  }
});

test("pause and resume keep the remaining time", async () => {
  const t = setup();
  await t.start();
  t.advance(10);
  const paused = await t.embed("pause");
  assert.equal(paused.pausedRemaining, 15 * MINUTE);

  t.advance(30);
  assert.equal((await t.embed("state")).phase, "work");
  const resumed = await t.embed("resume");
  assert.equal(resumed.endsAt - t.clock.now, 15 * MINUTE);

  t.advance(15);
  await t.embed("state");
  await t.embed("pack");
  assert.match(t.logLines()[0], / 25m$/);
});

test("doneToday resets on a new day", async () => {
  const t = setup();
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  assert.equal(t.plugin._state.doneToday, 1);
  t.advance(24 * 60);
  assert.equal((await t.embed("state")).doneToday, 0);
});

test("appends below an existing Pomodoro Log section, keeping later sections", async () => {
  const t = setup({ jot: "# Today\n## Pomodoro Log\n- 08:00 🍅 Earlier 25m\n## Notes\nhello" });
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  assert.equal(
    t.jotText(),
    "# Today\n## Pomodoro Log\n- 08:00 🍅 Earlier 25m\n" +
      "- 09:25 🍅 Write report ([note](https://www.amplenote.com/notes/note-1)) 25m\n## Notes\nhello",
  );
});

test("the log section ends at any heading or horizontal rule, but not at a # inside a code block", async () => {
  for (const [before, after] of [
    ["- 08:00 a", "### Personal\nprivate"],
    ["- 08:00 a", "---\nafter the rule"],
    ["- 08:00 a\n```\n# not a heading\n```", "## Notes\nhello"],
  ]) {
    const t = setup({ jot: `# Today\n## **Pomodoro Log**\n${before}\n${after}` });
    await t.start();
    t.advance(25);
    await t.embed("state");
    await t.embed("pack");
    assert.equal(t.jotText(),
      `# Today\n## **Pomodoro Log**\n${before}\n- 09:25 🍅 Write report ([note](https://www.amplenote.com/notes/note-1)) 25m\n${after}`);
  }
});

test("if Amplenote can't find the log section, a new one is added instead of losing the line", async () => {
  const t = setup({ jot: "# Today\n## Pomodoro Log\n- 08:00 a\n" });
  const dailyJot = t.app.notes.dailyJot;
  t.app.notes.dailyJot = async timestamp => ({ ...(await dailyJot(timestamp)), replaceContent: async () => false });
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  assert.match(t.jotText(), /- 08:00 a\n## Pomodoro Log\n- 09:25 🍅 Write report .* 25m\n$/);
});

test("a log line that couldn't be written is kept and written on a later reconcile, once", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const t = setup();
  const dailyJot = t.app.notes.dailyJot;
  t.app.notes.dailyJot = async () => { throw new Error("offline"); };
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  await t.flush();
  assert.equal(t.logLines().length, 0);
  assert.match(t.alerts.at(-1).message, /Couldn't write to the Daily Jot of Mon Nov 23 2026 \(offline\)\. The line is kept, and AmplePomo will try again/);
  assert.equal(JSON.parse(t.app.settings.pomoState).pendingLogs.length, 1);

  await t.embed("state"); // still offline: kept, and no new alert
  assert.equal(t.plugin._state.pendingLogs.length, 1);
  const alerts = t.alerts.length;

  t.app.notes.dailyJot = dailyJot;
  t.advance(1);
  await Promise.all([t.embed("state"), t.embed("state")]);
  await t.embed("state");
  assert.deepEqual(t.logLines(), ["- 09:25 🍅 Write report ([note](https://www.amplenote.com/notes/note-1)) 25m"]);
  assert.deepEqual(JSON.parse(t.app.settings.pomoState).pendingLogs, []);
  assert.equal(t.alerts.length, alerts);
});

test("a retried log line that did get written the first time isn't written again", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const t = setup({ jot: "## Pomodoro Log\n- 08:00 a" });
  const dailyJot = t.app.notes.dailyJot;
  t.app.notes.dailyJot = async timestamp => {
    const jot = await dailyJot(timestamp);
    return { ...jot, async replaceContent(...args) { await jot.replaceContent(...args); throw new Error("timeout"); } };
  };
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  assert.equal(t.plugin._state.pendingLogs.length, 1);
  t.app.notes.dailyJot = dailyJot;
  t.advance(1);
  await t.embed("state");
  assert.equal(t.logLines().length, 2);
  assert.equal(t.plugin._state.pendingLogs.length, 0);
});

// Another device saves a newer state with a pomodoro "NEW" running.
function saveNewerWork(t, changes = {}) {
  const saved = JSON.parse(t.app.settings.pomoState);
  t.app.settings.pomoState = JSON.stringify({ ...saved, phase: "work", pomoId: "NEW", pomoStart: T0, phaseStart: T0,
    endsAt: T0 + 25 * MINUTE, pendingLogs: [], updatedAt: saved.updatedAt + 1000, ...changes });
}

// A Daily Jot whose sections are given as Amplenote would report them, so these tests don't
// depend on a second markdown parser. Records what the plugin asks it to do.
function jotFixture(content, headings) {
  const calls = [];
  const jot = {
    async content() { return content; },
    async sections() { return headings.map(text => ({ heading: text == null ? null : { text, level: 2 } })); },
    async replaceContent(markdown, options) { calls.push(["replace", markdown, options.section.heading.text]); return true; },
    async insertContent(markdown, options) { calls.push(["insert", markdown, options]); },
  };
  return { calls, app: { notes: { dailyJot: async () => jot } } };
}

test("the log section is found like Amplenote finds it, and a section it can't pin down is never overwritten", async () => {
  const t = setup();
  const entry = { id: "p1", at: t.clock.now, line: "- 09:25 🍅 x 25m" };
  const write = async (content, headings) => {
    const jot = jotFixture(content, headings);
    await t.plugin._writeLog(jot.app, entry).catch(error => jot.calls.push(["error", error.message]));
    return jot.calls;
  };
  // A ~~~ line inside a ``` block doesn't close it, so "# sample" stays inside the section.
  assert.deepEqual(await write("# Today\n## Pomodoro Log\n- a\n```\n~~~\n# sample\n```\n## Notes\nn", ["Today", "Pomodoro Log", "Notes"]),
    [["replace", "- a\n```\n~~~\n# sample\n```\n- 09:25 🍅 x 25m · p1", "Pomodoro Log"]]);
  // Headings are compared as plain text: a linked or bold heading is the log section...
  assert.deepEqual(await write("## [Pomodoro Log](https://example.org)\n- a", ["Pomodoro Log"]),
    [["replace", "- a\n- 09:25 🍅 x 25m · p1", "Pomodoro Log"]]);
  assert.deepEqual(await write("## __Pomodoro__ Log\n- a", ["Pomodoro Log"]),
    [["replace", "- a\n- 09:25 🍅 x 25m · p1", "Pomodoro Log"]]);
  // ...but a stray underscore isn't formatting, so this one isn't: a new section is added.
  assert.deepEqual(await write("## Pomodo_ro Log\n- a", ["Pomodo_ro Log"]),
    [["insert", "## Pomodoro Log\n- 09:25 🍅 x 25m · p1\n", { atEnd: true }]]);
  // Two log sections: nothing is written; the line is kept to be written later.
  const twice = await write("## [Pomodoro Log](https://example.org)\nfirst\n## Pomodoro Log\nsecond", ["Pomodoro Log", "Pomodoro Log"]);
  assert.deepEqual(twice, [["error", "couldn't tell which \"Pomodoro Log\" section to add to; merge them, or make the heading plain text"]]);
  // This parser and Amplenote disagree, about how many there are or which heading it is: nothing is written either.
  assert.equal((await write("## Pomodoro Log\n- a", ["Pomodoro Log", "Pomodoro Log"]))[0][0], "error");
  assert.equal((await write("## Pomodo_r_o Log\nWRONG\n## **_Pomodoro Log_**\nKEEP", ["Pomodo_r_o Log", "Pomodoro Log"]))[0][0], "error");
  assert.equal((await write("# Today\n## **_Pomodoro Log_**\nKEEP", ["Today", "Pomodoro Log"]))[0][0], "error");
});

test("a log line that keeps failing doesn't hold up the others, and is retried at most once a minute", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const t = setup();
  const days = [];
  const dailyJot = t.app.notes.dailyJot;
  t.app.notes.dailyJot = async timestamp => {
    days.push(timestamp);
    if (timestamp < at(0)) throw new Error("read-only"); // yesterday's jot
    return dailyJot(timestamp);
  };
  t.plugin._load(t.app);
  t.plugin._set({ pendingLogs: [
    { id: "old-1", at: at(23, 0, -1) * 1000, line: "- 23:00 🍅 Yesterday 25m" },
    { id: "new-1", at: T0, line: "- 09:00 🍅 Today 25m" },
  ] });
  await t.embed("state");
  assert.deepEqual(t.logLines(), ["- 09:00 🍅 Today 25m"]);
  assert.deepEqual(t.plugin._state.pendingLogs.map(entry => entry.id), ["old-1"]);
  await t.embed("state");
  assert.equal(days.length, 2); // not retried within a minute
  t.advance(1);
  await t.embed("state");
  assert.equal(days.length, 3);
});

test("a newer save keeps the lines still pending here, and saves them, even when none could be written, and old commands don't act on it", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const pending = [{ id: "p-1", at: T0, line: "- 09:00 🍅 a 25m" }, { id: "p-2", at: T0, line: "- 09:00 🍅 b 25m" }];
  for (const when of ["before", "while writing", "while waiting a minute to retry"]) {
    const t = setup();
    await t.start();
    t.plugin._set({ pendingLogs: pending });
    await t.plugin._persist(t.app);
    if (when !== "while writing") saveNewerWork(t);
    if (when === "while waiting a minute to retry") t.plugin._retryAt = Infinity;
    t.app.notes.dailyJot = async () => {
      if (when === "while writing") saveNewerWork(t);
      throw new Error("offline");
    };
    const view = await t.embed("stop"); // from a sidebar still showing the first pomodoro
    assert.equal(view.phase, "work", when);
    assert.equal(t.plugin._state.pomoId, "NEW");
    assert.deepEqual(t.plugin._state.pendingLogs.map(entry => entry.id), ["p-1", "p-2"]);
    assert.equal(JSON.parse(t.app.settings.pomoState).pomoId, "NEW");
    const reloaded = new Function(`return (${source})`)(); // e.g. the app was restarted
    assert.deepEqual(reloaded._load(t.app).pendingLogs.map(entry => entry.id), ["p-1", "p-2"], when);
  }
});

test("at most the latest 20 unwritten log lines are kept, whether added here or merged from a newer save", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const t = setup();
  await t.start();
  t.plugin._set({ pendingLogs: [{ id: "here-1", at: T0, line: "- a" }, { id: "here-2", at: T0, line: "- b" }] });
  saveNewerWork(t, { pendingLogs: Array.from({ length: 20 }, (_, i) => ({ id: `saved-${i}`, at: at(9, 0, i - 20) * 1000, line: "- c" })) });
  assert.equal(t.plugin.appOption["Stop"].check.call(t.plugin, t.app), true);
  assert.equal(t.plugin._state.pendingLogs.length, 20);
  assert.deepEqual(t.plugin._state.pendingLogs.slice(-3).map(entry => entry.id), ["saved-19", "here-1", "here-2"]);
  assert.equal(t.alerts.length, 0); // a menu check only looks; the user is told once the merge is saved
  t.app.notes.dailyJot = async () => { throw new Error("offline"); };
  await t.embed("state");
  assert.match(t.alerts.at(-1).message, /^🍅 2 unwritten Daily Jot line\(s\) from Tue Nov 03 2026 on were dropped/);

  t.plugin._set({ pendingLogs: t.plugin._pendingWith([{ id: "new", at: T0 + 1, line: "- d" }]) });
  assert.equal(t.plugin._state.pendingLogs.length, 20);
  assert.equal(t.plugin._state.pendingLogs.at(-1).id, "new");
});

test("lines just written don't count toward the 20 kept when a newer save comes in meanwhile", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const t = setup();
  await t.start();
  const ok = { id: "ok", at: T0, line: "- 09:00 🍅 ok 25m" }, fail = { id: "fail", at: T0 + MINUTE, line: "- 09:01 🍅 fail 25m" };
  t.plugin._set({ pendingLogs: [ok, fail] });
  await t.plugin._persist(t.app);
  const older = Array.from({ length: 20 }, (_, i) => ({ id: `b${i}`, at: at(9, 0, i - 20) * 1000, line: "- c" }));
  const dailyJot = t.app.notes.dailyJot;
  t.app.notes.dailyJot = async timestamp => {
    if (timestamp * 1000 !== fail.at) return dailyJot(timestamp);
    saveNewerWork(t, { pendingLogs: older });
    throw new Error("offline");
  };
  await t.embed("state");
  assert.deepEqual(t.logLines(), ["- 09:00 🍅 ok 25m"]);
  assert.deepEqual(JSON.parse(t.app.settings.pomoState).pendingLogs.map(entry => entry.id), [...older.slice(1).map(entry => entry.id), "fail"]);
  assert.match(t.alerts.at(-1).message, /^🍅 1 unwritten Daily Jot line\(s\) from Tue Nov 03 2026 on were dropped/);
});

test("an old line that keeps failing is retried at most once a minute, and isn't reported when new lines are written", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const t = setup();
  const tries = [];
  const dailyJot = t.app.notes.dailyJot;
  t.app.notes.dailyJot = async timestamp => {
    if (timestamp >= at(0)) return dailyJot(timestamp);
    tries.push(timestamp);
    throw new Error("read-only"); // yesterday's jot
  };
  t.plugin._load(t.app);
  t.plugin._set({ pendingLogs: [{ id: "old-1", at: at(23, 0, -1) * 1000, line: "- 23:00 🍅 Yesterday 25m" }] });
  for (let i = 0; i < 3; i++) {
    await t.start();
    t.clock.now += 6000;
    await t.embed("unripe");
  }
  assert.equal(t.logLines().length, 3);
  assert.equal(tries.length, 1);
  assert.equal(t.alerts.filter(alert => /Couldn't write/.test(alert.message)).length, 0);
  t.advance(1);
  await t.embed("state");
  assert.equal(tries.length, 2);
});

test("writing pending lines keeps a newer timer saved meanwhile, and the lines still pending", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const t = setup();
  t.plugin._load(t.app);
  t.plugin._set({ pendingLogs: [{ id: "p-1", at: T0, line: "- 09:00 🍅 Earlier 25m" }, { id: "p-2", at: T0, line: "- 09:00 🍅 Fails 25m" }] });
  await t.plugin._persist(t.app);
  const dailyJot = t.app.notes.dailyJot;
  t.app.notes.dailyJot = async timestamp => {
    saveNewerWork(t); // meanwhile, another device starts a pomodoro (and hasn't seen the pending lines)
    const jot = await dailyJot(timestamp);
    return { ...jot, async replaceContent() { throw new Error("busy"); }, async insertContent(markdown, options) {
      if (markdown.includes("Fails")) throw new Error("busy");
      return jot.insertContent(markdown, options);
    } };
  };
  await t.embed("state");
  const now = JSON.parse(t.app.settings.pomoState);
  assert.equal(now.pomoId, "NEW");
  assert.deepEqual(now.pendingLogs.map(entry => entry.id), ["p-2"]);
  assert.deepEqual(t.logLines(), ["- 09:00 🍅 Earlier 25m"]);
});

test("if saving a settled pomodoro is refused, nothing changes and it can be tried again", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const t = setup();
  await t.start();
  t.advance(12);
  const setSetting = t.app.setSetting;
  t.app.setSetting = async () => { throw new Error("quota"); };
  const view = await t.embed("finish");
  await t.flush();
  assert.equal(view.phase, "work");
  assert.match(t.alerts.at(-1).message, /Couldn't save the timer \(quota\), so nothing changed/);
  assert.equal(t.tasks["task-1"].completedAt, undefined);
  assert.equal(t.logLines().length, 0);
  assert.equal(JSON.parse(t.app.settings.pomoState).phase, "work");

  t.app.setSetting = setSetting;
  assert.equal((await t.embed("finish")).phase, "break");
  assert.deepEqual(t.logLines(), ["- 09:12 🍅 Write report ([note](https://www.amplenote.com/notes/note-1)) 12m ✅"]);
});

test("other calls wait until a pomodoro is settled, so they don't log or save it half-way", async ctx => {
  ctx.mock.method(console, "error", () => {});
  // The save is refused only after a sync came in.
  const t = setup();
  await t.start();
  t.advance(12);
  let refuse;
  const setSetting = t.app.setSetting;
  t.app.setSetting = () => new Promise((resolve, reject) => { refuse = reject; });
  const finishing = t.embed("finish");
  await t.flush();
  t.app.setSetting = setSetting;
  const syncing = t.embed("state");
  await t.flush();
  refuse(new Error("quota"));
  const [finished, synced] = await Promise.all([finishing, syncing]);
  assert.deepEqual([finished.phase, synced.phase, JSON.parse(t.app.settings.pomoState).phase], ["work", "work", "work"]);
  assert.equal(t.logLines().length, 0);
  assert.equal(t.tasks["task-1"].completedAt, undefined);

  // Checking the task off is slow, and a sync comes in meanwhile: the line still gets its ✅.
  let checkOff;
  const updateTask = t.app.updateTask;
  t.app.updateTask = (...args) => new Promise(resolve => { checkOff = () => resolve(updateTask(...args)); });
  const finishingAgain = t.embed("finish");
  await t.flush();
  const syncingAgain = t.embed("state");
  await t.flush();
  checkOff();
  await Promise.all([finishingAgain, syncingAgain]);
  assert.deepEqual(t.logLines(), ["- 09:12 🍅 Write report ([note](https://www.amplenote.com/notes/note-1)) 12m ✅"]);
});

test("a call that was already syncing waits for a pomodoro being settled before it logs or saves", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const t = setup();
  await t.start();
  t.advance(12);
  t.plugin._set({ counts: { "task-1": 1 } });
  t.plugin._prunedDay = null; // the daily cleanup is due, so the sync looks the task up
  let lookedUp, refuse;
  const getTask = t.app.getTask;
  t.app.getTask = uuid => new Promise(resolve => { lookedUp = () => resolve(getTask(uuid)); });
  const syncing = t.embed("state");
  await t.flush();
  t.app.getTask = getTask;
  const setSetting = t.app.setSetting;
  t.app.setSetting = () => new Promise((resolve, reject) => { refuse = reject; });
  const finishing = t.embed("finish");
  await t.flush();
  t.app.setSetting = setSetting;
  lookedUp();
  await t.flush();
  refuse(new Error("quota"));
  const [synced, finished] = await Promise.all([syncing, finishing]);
  assert.deepEqual([synced.phase, finished.phase, JSON.parse(t.app.settings.pomoState).phase], ["work", "work", "work"]);
  assert.equal(t.logLines().length, 0);
});

// A reloaded plugin whose first sync of the day looks the counted task up, then a navigation and a finish at once.
async function navigateWhileFinishing(t, setSetting = t.app.setSetting) {
  await t.start();
  t.advance(12);
  const s = t.plugin._state;
  t.app.settings.pomoState = JSON.stringify({ ...s, counts: { "task-1": 1 } });
  const plugin = new Function(`return (${source})`)();
  plugin._now = () => t.clock.now;
  const getTask = t.app.getTask;
  t.app.getTask = uuid => getTask(uuid).then(task => ({ ...task }));
  t.app.setSetting = setSetting;
  await Promise.all([plugin.onNavigate(t.app), plugin.onEmbedCall(t.app, "finish", s.pomoId)]);
  return { plugin, pomoId: s.pomoId };
}

test("a navigation sync never logs a pomodoro whose settling save is refused", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const t = setup();
  const save = t.app.setSetting;
  let saves = 0;
  const { plugin, pomoId } = await navigateWhileFinishing(t, async function(...args) {
    if (++saves === 1) throw new Error("disk");
    return save.apply(this, args);
  });
  assert.equal(plugin._state.phase, "work");
  assert.equal(t.task.completedAt, undefined);
  assert.equal(t.logLines().length, 0);
  t.advance(3);
  await plugin.onEmbedCall(t.app, "finish", pomoId);
  assert.ok(t.task.completedAt);
  assert.deepEqual(t.logLines(), ["- 09:15 🍅 Write report ([note](https://www.amplenote.com/notes/note-1)) 15m ✅"]);
});

test("a navigation sync during a finish doesn't write its line before the task is checked off", async () => {
  const t = setup();
  await navigateWhileFinishing(t);
  assert.ok(t.task.completedAt);
  assert.deepEqual(t.logLines(), ["- 09:12 🍅 Write report ([note](https://www.amplenote.com/notes/note-1)) 12m ✅"]);
});

test("time's up and a missed confirmation are announced once, even when a sync and the sidebar notice them together", async () => {
  const t = setup();
  await t.start();
  t.advance(25);
  await Promise.all([t.embed("state"), t.plugin.onNavigate(t.app)]);
  t.advance(10);
  await Promise.all([t.embed("state"), t.plugin.onNavigate(t.app)]);
  const count = text => t.alerts.filter(alert => alert.message.includes(text)).length;
  assert.deepEqual([count("Time's up"), count("wasn't confirmed")], [1, 1]);
  assert.equal(t.logLines().length, 1);
});

test("a settled pomodoro's log line is saved with it, so a reloaded plugin still writes it", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const t = setup();
  const dailyJot = t.app.notes.dailyJot;
  t.app.notes.dailyJot = async () => { throw new Error("closed"); }; // e.g. the app closed before the write
  await t.start();
  t.advance(25);
  await t.embed("state");
  const saves = [];
  const setSetting = t.app.setSetting;
  t.app.setSetting = async function(key, value) { saves.push(value); return setSetting.call(this, key, value); };
  await t.embed("pack");
  assert.equal(t.logLines().length, 0);

  t.app.settings.pomoState = saves[0]; // the plugin stopped right after saving the settled state
  t.app.notes.dailyJot = dailyJot;
  const reloaded = new Function(`return (${source})`)();
  reloaded._now = () => t.clock.now;
  await reloaded.onEmbedCall(t.app, "state");
  assert.equal(t.logLines().length, 1);
  assert.deepEqual(JSON.parse(t.app.settings.pomoState).pendingLogs, []);
});

test("a line counts as already written only if it ends with the pomodoro's id marker", async () => {
  const t = setup();
  const write = async content => {
    const jot = jotFixture(content, ["Pomodoro Log"]);
    await t.plugin._writeLog(jot.app, { id: "p1", at: T0, line: "- 09:25 🍅 x 25m" });
    return jot.calls.length;
  };
  assert.equal(await write("## Pomodoro Log\n- 08:00 🍅 a 25m · p10\nabout p1 and xp1"), 1);
  assert.equal(await write("## Pomodoro Log\n- 09:25 🍅 edited by hand · p1"), 0);
});

test("a pomodoro that ends before midnight is logged in that day's jot, even if confirmed after it", async () => {
  const t = setup();
  const days = [];
  const dailyJot = t.app.notes.dailyJot;
  t.app.notes.dailyJot = timestamp => { days.push(timestamp); return dailyJot(timestamp); };
  t.advance(14 * 60 + 34);
  await t.start(); // ends at 23:59
  t.advance(25);
  await t.embed("state");
  const otherApp = { ...t.app, settings: { ...t.app.settings } };
  const other = new Function(`return (${source})`)();
  other._now = () => t.clock.now;
  await other.onEmbedCall(otherApp, "state");

  t.advance(2);
  await t.embed("pack"); // 00:01
  t.advance(10);
  await other.onEmbedCall(otherApp, "state"); // unconfirmed there, at 23:59
  assert.deepEqual(days, [at(23, 59), at(23, 59)]);
  assert.deepEqual(t.logLines(), ["- 00:01 🍅 Write report ([note](https://www.amplenote.com/notes/note-1)) 25m"]);
});

test("a deleted task doesn't break logging", async () => {
  const t = setup();
  await t.start();
  delete t.tasks["task-1"];
  t.advance(25);
  await t.embed("state");
  const view = await t.embed("pack");
  assert.equal(view.phase, "break");
  assert.equal(t.logLines().length, 1);
});

test("the split hint shows on every 6th pomodoro of a task", async () => {
  const t = setup();
  const finishOne = async () => {
    await t.start();
    t.advance(25);
    await t.embed("state");
    await t.embed("pack");
    await t.embed("stop");
  };
  const hints = () => t.alerts.filter(alert => /Split/.test(alert.message)).length;

  for (let i = 0; i < 5; i++) await finishOne();
  assert.equal(hints(), 0);
  await finishOne(); // 6th
  assert.equal(hints(), 1);
  assert.match(t.alerts.at(-1).message, /6 🍅 \(about 2\.5 h\)/);
  await finishOne(); // 7th
  assert.equal(hints(), 1);
  for (let i = 0; i < 5; i++) await finishOne(); // 12th
  assert.equal(hints(), 2);
  assert.equal(t.tasks["task-1"].content, "Write report");
});

test("the sidebar knows which pomodoro of the task this is", async () => {
  const t = setup();
  await t.start();
  assert.equal((await t.embed("state")).taskCount, 0);
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  t.advance(5);
  const idle = await t.embed("state");
  assert.equal(idle.taskCount, 1);
  const again = await t.embed("again");
  assert.equal(again.taskCount, 1);
});

test("counts survive a plugin reload and show up in today's list", async () => {
  const t = setup();
  t.tasks["task-1"].startAt = at(9);
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  const reloaded = new Function(`return (${source})`)();
  reloaded._now = () => t.clock.now;
  const list = await reloaded.onEmbedCall(t.app, "tasks");
  assert.equal(list[0].tomatoes, 1);
});

test("existing tomatoes are stripped from the logged task text", async () => {
  const t = setup({ taskContent: "Write report 🍅 🍅" });
  await t.start();
  assert.equal((await t.embed("state")).taskText, "Write report");
});

test("discarding work drops the pomodoro without logging", async () => {
  const t = setup();
  await t.start();
  t.advance(10);
  assert.equal((await t.embed("stop")).phase, "idle");
  t.advance(30);
  await t.embed("state");
  assert.equal(t.logLines().length, 0);
  assert.equal(t.alerts.length, 0);
});

test("unknown commands and stopping while idle change nothing", async () => {
  const t = setup();
  await t.embed("state");
  for (const action of ["__proto__", "constructor", "toString"]) assert.equal((await t.embed(action)).phase, "idle");
  await t.embed("stop");
  assert.equal(t.app.settings.pomoState, undefined); // nothing was saved
});

test("settings override durations", async () => {
  const t = setup({ settings: { "Work minutes": "1", "Short break minutes": "2", "Pack window minutes": "1" } });
  await t.start();
  t.advance(1);
  assert.equal((await t.embed("state")).phase, "pack");
  t.advance(1);
  assert.equal((await t.embed("state")).phase, "idle");
});

test("state survives a plugin reload", async () => {
  const t = setup();
  await t.start();
  const reloaded = new Function(`return (${source})`)();
  reloaded._now = () => t.clock.now;
  const state = await reloaded._reconcile(t.app);
  assert.equal(state.phase, "work");
  assert.equal(state.task.text, "Write report");
});

test("a saved state that isn't valid, or misses what its phase needs, is ignored with a warning, and the timer starts idle", async ctx => {
  const warn = ctx.mock.method(console, "error", () => {});
  const work = { phase: "work", pomoId: "p", pomoStart: T0, phaseStart: T0, endsAt: T0 + 25 * MINUTE, counts: {}, updatedAt: T0 };
  const bad = ["{", "[]", '{"phase":"nap","counts":{}}', ...[{ counts: null }, { endsAt: null }, { pomoStart: null }, { pomoId: null },
    { phaseStart: null }, { counts: { "task-1": "2" } }, { counts: [] }, { counts: { "task-1": -1 } }, { doneToday: 1.5 }]
    .map(change => JSON.stringify({ ...work, ...change }))];
  for (const pomoState of bad) {
    const view = await setup({ settings: { pomoState } }).embed("state");
    assert.equal(view.phase, "idle", pomoState);
    assert.equal(view.doneToday, 0);
  }
  assert.equal(warn.mock.callCount(), bad.length);
});

test("a broken pending log line is dropped on its own", async ctx => {
  const warn = ctx.mock.method(console, "warn", () => {});
  const pendingLogs = [null, { id: "", at: T0, line: "x" }, { id: "p-1", at: T0, line: "- 08:00 🍅 Earlier 25m" }];
  const t = setup({ settings: { pomoState: JSON.stringify({ phase: "idle", counts: { "task-1": 2 }, pendingLogs, updatedAt: T0 }) } });
  await t.embed("state");
  assert.deepEqual(t.logLines(), ["- 08:00 🍅 Earlier 25m"]);
  assert.equal(t.plugin._count("task-1"), 2);
  assert.ok(warn.mock.callCount() >= 1);
});

test("starting without a sidebar (mobile) explains the deadline", async () => {
  const t = setup();
  t.sidebar.available = false;
  await t.start();
  await t.flush();
  assert.match(t.alerts[0].message, /Ends at 09:25.*confirm by 09:35/);
});

test("renderEmbed returns HTML with the initial state", async () => {
  const t = setup();
  await t.start();
  const html = await t.plugin.renderEmbed(t.app);
  assert.match(html, /callAmplenotePlugin/);
  assert.match(html, /"phase":"work"/);
});

test("the sidebar's script parses, even with a task named like a closing script tag", async () => {
  const t = setup({ taskContent: "Fix </script><b>" });
  await t.start();
  for (const dark of ["dark", "light"]) {
    t.app.context.lightDarkMode = dark;
    const scripts = [...(await t.plugin.renderEmbed(t.app)).matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 1);
    new Function(scripts[0][1]);
  }
});


// Runs the sidebar's script against a bare-bones fake DOM, enough for the floating timer.
function runSidebar(html, requestPictureInPicture) {
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
  const created = [], stopped = [], clicks = [], ids = {};
  const element = tag => {
    const listeners = {};
    const el = {
      tag, style: {}, dataset: {}, readyState: 1, textContent: "",
      appendChild: child => child, remove() { el.removed = true; },
      addEventListener: (type, listener) => { listeners[type] = listener; },
      set innerHTML(value) {},
      getContext: () => new Proxy({}, { get: (target, key) => key === "measureText" ? () => ({ width: 0 }) : () => {} }),
      captureStream: () => ({ getTracks: () => [{ stop: () => stopped.push(el) }] }),
      play: async () => {},
      requestPictureInPicture: () => requestPictureInPicture(el),
      fire: type => listeners[type](),
    };
    created.push(el);
    return el;
  };
  const document = {
    pictureInPictureEnabled: true, body: element("body"),
    getElementById: id => ids[id] || (ids[id] = element(id)),
    createElement: element,
    addEventListener: (type, listener) => clicks.push(listener),
  };
  const window = { callAmplenotePlugin: () => new Promise(() => {}) };
  new Function("document", "window", "navigator", "HTMLCanvasElement", "matchMedia", "Worker", "setInterval", "setTimeout", script)(
    document, window, {}, { prototype: { captureStream() {} } }, () => ({ matches: false }),
    function() { throw new Error("no workers"); }, () => {}, () => {});
  const click = action => clicks.forEach(listener => listener({ target: { closest: () => ({ dataset: { action } }) } }));
  return { click, videos: () => created.filter(el => el.tag === "video"), stopped };
}

test("the floating timer's stream stops when its window closes or can't open, and a second click doesn't ask twice", async () => {
  const t = setup();
  await t.start();
  let requests = 0, answer;
  const ui = runSidebar(await t.plugin.renderEmbed(t.app), () => { requests++; return new Promise((resolve, reject) => { answer = { resolve, reject }; }); });
  assert.equal(ui.videos().length, 0); // nothing until it's asked for
  ui.click("pip");
  ui.click("pip");
  assert.equal(requests, 1);
  answer.reject(new Error("NotAllowedError"));
  await t.flush();
  assert.equal(ui.stopped.length, 1);
  assert.ok(ui.videos()[0].removed);

  ui.click("pip");
  answer.resolve();
  await t.flush();
  ui.videos()[1].fire("leavepictureinpicture");
  assert.equal(ui.stopped.length, 2);
});

test("lists today's scheduled tasks across domains, in start order, as plain text", async () => {
  const t = setup();
  t.addTask({ uuid: "late", content: "Review [PR](https://example.com/pr) **now** 🍅 🍅", startAt: at(15) });
  t.plugin._load(t.app);
  t.plugin._set({ counts: { late: 3 } });
  t.addTask({ uuid: "early", content: "Morning email", startAt: at(8, 30) }, ["d-total"]);
  t.addTask({ uuid: "tomorrow", content: "Tomorrow", startAt: at(9, 0, 1) });
  t.addTask({ uuid: "yesterday", content: "Yesterday", startAt: at(23, 0, -1) });
  t.addTask({ uuid: "unscheduled", content: "Someday", startAt: null });
  t.addTask({ uuid: "done", content: "Done", startAt: at(10), completedAt: at(10, 30) });

  const list = await t.embed("tasks");
  assert.deepEqual(list.map(task => task.uuid), ["early", "late"]);
  assert.deepEqual(list[1], { uuid: "late", text: "Review PR now", startAt: at(15) * 1000, tomatoes: 3 });
});

test("a task domain whose notes are all in a larger domain isn't fetched again", async () => {
  const t = setup();
  t.addTask({ uuid: "late", content: "Review PR", startAt: at(15) });
  const fetched = [];
  const getTaskDomainTasks = t.app.getTaskDomainTasks;
  t.app.getTaskDomainTasks = uuid => { fetched.push(uuid); return getTaskDomainTasks(uuid); };
  assert.deepEqual((await t.embed("tasks")).map(task => task.uuid), ["late"]);
  assert.deepEqual(fetched, ["d-total"]);
});

test("starting a task from the sidebar list doesn't reopen the sidebar", async () => {
  const t = setup();
  t.addTask({ uuid: "late", content: "Review [PR](https://example.com/pr)", startAt: at(15) });
  const view = await t.embed("start", "late");
  assert.equal(view.phase, "work");
  assert.equal(view.taskText, "Review PR");
  assert.equal(t.sidebar.opened, 0);

  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  assert.match(t.logLines()[0], /🍅 Review PR \(\[note\]\(https:\/\/www\.amplenote\.com\/notes\/note-2\)\) 25m$/);
  assert.equal(t.tasks.late.content, "Review [PR](https://example.com/pr)");
});

test("the app option picks a task from today's schedule", async () => {
  const t = setup();
  t.addTask({ uuid: "late", content: "Review PR", startAt: at(15) });
  t.app.promptResponse = "late";
  await t.plugin.appOption["Start a task from today"].call(t.plugin, t.app);
  assert.deepEqual(t.prompts[0].options.inputs[0].options, [{ label: "15:00 Review PR", value: "late" }]);
  assert.equal(t.plugin._state.phase, "work");
  assert.equal(t.plugin._state.task.uuid, "late");
  assert.equal(t.sidebar.opened, 1);
});

test("the app option explains when nothing is scheduled today", async () => {
  const t = setup();
  await t.plugin.appOption["Start a task from today"].call(t.plugin, t.app);
  assert.equal(t.prompts.length, 0);
  assert.match(t.alerts[0].message, /No tasks are scheduled/);
});

test("the app option says so when today's tasks can't be looked up", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const t = setup();
  t.app.getTaskDomains = async () => { throw new Error("offline"); };
  assert.equal(await t.embed("tasks"), null);
  await t.plugin.appOption["Start a task from today"].call(t.plugin, t.app);
  assert.match(t.alerts[0].message, /Couldn't load today's tasks/);
});

test("finishing the task early counts the pomodoro and checks the task off", async () => {
  const t = setup();
  await t.start();
  t.advance(12);
  const view = await t.embed("finish");
  assert.equal(view.phase, "break");
  assert.equal(view.doneToday, 1);
  assert.equal(view.taskText, null);
  assert.match(t.logLines()[0], / 12m ✅$/);
  assert.equal(t.tasks["task-1"].content, "Write report");
  assert.equal(t.tasks["task-1"].completedAt, Math.floor(t.clock.now / 1000));
  assert.equal(t.plugin._count("task-1"), 0);
});

test("finishing while paused only counts the time worked", async () => {
  const t = setup();
  await t.start();
  t.advance(10);
  await t.embed("pause");
  t.advance(20);
  await t.embed("finish");
  assert.match(t.logLines()[0], / 10m ✅$/);
});

test("the task can be checked off from the time's-up alert", async () => {
  const t = setup();
  await t.start();
  t.app.alertResponse = "finish";
  t.advance(25);
  await t.embed("state");
  await t.flush();
  assert.equal(t.plugin._state.phase, "break");
  assert.ok(t.tasks["task-1"].completedAt);
  assert.match(t.logLines()[0], / 25m ✅$/);
});

test("finish does nothing outside work or pack", async () => {
  const t = setup();
  await t.embed("finish");
  assert.equal(t.logLines().length, 0);
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  await t.embed("finish");
  assert.equal(t.logLines().length, 1);
  assert.equal(t.tasks["task-1"].completedAt, undefined);
});

test("continuing the same task from a break ends the break and starts the next pomodoro", async () => {
  const t = setup();
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  t.advance(2);
  const view = await t.embed("again");
  assert.equal(view.phase, "work");
  assert.equal(view.taskText, "Write report");
  assert.equal(view.taskCount, 1);
  assert.equal(view.endsAt - t.clock.now, 25 * MINUTE);
  assert.equal(t.sidebar.opened, 1); // only the first start opened it
});

test("there is nothing to continue after the task was finished", async () => {
  const t = setup();
  await t.start();
  t.advance(10);
  await t.embed("finish");
  const view = await t.embed("again");
  assert.equal(view.phase, "break");
});

test("continuing a task uses its current text, and stops if it was finished elsewhere", async () => {
  const t = setup();
  await t.start();
  await t.embed("unripe");
  t.tasks["task-1"].content = "Write the report";
  assert.equal((await t.embed("again")).taskText, "Write the report");

  await t.embed("unripe");
  t.tasks["task-1"].completedAt = at(9, 30);
  const view = await t.embed("again");
  await t.flush();
  assert.equal(view.phase, "idle");
  assert.equal(view.taskText, null);
  assert.match(t.alerts.at(-1).message, /nothing to continue/);
});

test("the break-over alert can start the next pomodoro on the same task", async () => {
  const t = setup();
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  t.app.alertResponse = "again";
  t.advance(5);
  await t.embed("state");
  await t.flush();
  assert.equal(t.plugin._state.phase, "work");
  assert.equal(t.sidebar.opened, 2);
});

test("the time's-up alert's other buttons do what they say, and dismissing it does nothing", async () => {
  for (const [response, phase] of [["extend", "work"], [null, "pack"]]) {
    const t = setup();
    await t.start();
    t.app.alertResponse = response;
    t.advance(25);
    await t.embed("state");
    await t.flush();
    assert.equal(t.plugin._state.phase, phase);
    assert.equal(t.alerts[0].options.primaryAction.label, "Pomodoro done ✓");
  }
});

test("a change saved on another device is picked up", async () => {
  const t = setup();
  const other = new Function(`return (${source})`)();
  other._now = () => t.clock.now;
  assert.equal((await other._reconcile(t.app)).phase, "idle"); // loaded before the start below

  await t.start();
  t.advance(1);
  const seen = await other.onEmbedCall(t.app, "state");
  assert.equal(seen.phase, "work");
  assert.equal(seen.taskText, "Write report");

  // Discarding on the other device shows up here too, instead of being overwritten.
  await other.onEmbedCall(t.app, "stop", seen.token);
  t.advance(1);
  assert.equal((await t.embed("state")).phase, "idle");
});

test("a pomodoro settled one after the other on two devices, before their settings synced, is logged once", async () => {
  const t = setup();
  await t.start();
  t.advance(25);
  await t.embed("state");
  // Another device that has seen the same pomodoro, but won't see this device's next save.
  const otherApp = { ...t.app, settings: { ...t.app.settings } };
  const other = new Function(`return (${source})`)();
  other._now = () => t.clock.now;
  await other.onEmbedCall(otherApp, "state");

  t.advance(1);
  await t.embed("pack");
  t.advance(10);
  assert.equal((await other.onEmbedCall(otherApp, "state")).phase, "idle"); // unconfirmed there
  assert.deepEqual(t.logLines(), ["- 09:26 🍅 Write report ([note](https://www.amplenote.com/notes/note-1)) 25m"]);
});

test("an older saved state doesn't override newer state in memory", async () => {
  const t = setup();
  await t.start();
  const older = t.app.settings.pomoState;
  t.advance(1);
  await t.embed("pause");
  t.app.settings.pomoState = older; // setSetting hasn't shown up in app.settings yet
  const view = await t.embed("state");
  assert.equal(view.phase, "work");
  assert.equal(view.pausedRemaining, 24 * MINUTE);
});

test("counts of tasks finished, dismissed or deleted elsewhere are forgotten the next day", async () => {
  const t = setup();
  t.addTask({ uuid: "dismissed", content: "Dismissed" });
  t.addTask({ uuid: "deleted", content: "Deleted" });
  t.addTask({ uuid: "open", content: "Still open" });
  await t.embed("state");
  t.plugin._set({ counts: { "task-1": 2, dismissed: 1, deleted: 1, open: 3 } });

  t.tasks["task-1"].completedAt = at(10);
  t.tasks.dismissed.dismissedAt = at(10);
  delete t.tasks.deleted;
  await t.embed("state");
  assert.equal(Object.keys(t.plugin._state.counts).length, 4); // already checked today

  t.advance(24 * 60);
  await t.embed("state");
  assert.deepEqual(t.plugin._state.counts, { open: 3 });
  assert.deepEqual(JSON.parse(t.app.settings.pomoState).counts, { open: 3 });
});

test("the confirmation window setting also accepts its old name", async () => {
  for (const name of ["Confirmation window minutes", "Pack window minutes"]) {
    const t = setup({ settings: { [name]: "3" } });
    assert.equal(t.plugin._config(t.app).packMs, 3 * MINUTE);
  }
  const both = setup({ settings: { "Confirmation window minutes": "2", "Pack window minutes": "7" } });
  assert.equal(both.plugin._config(both.app).packMs, 2 * MINUTE);
});

test("counts in settings are at least 1, and bad values fall back to the defaults", async () => {
  const t = setup({ settings: { "Pomodoros before long break": "0.4", "Pomodoros before split hint": "abc", "Work minutes": "-5" } });
  const cfg = t.plugin._config(t.app);
  assert.equal(cfg.longEvery, 1);
  assert.equal(cfg.splitEvery, 6);
  assert.equal(cfg.workMinutes, 25);
  for (const value of ["Infinity", "1e309", "37abc", "2000"]) {
    assert.equal(t.plugin._config({ settings: { "Work minutes": value } }).workMinutes, 25, value);
  }
});

test("an unfocused pomodoro is logged as unripe but doesn't count, and there's no break", async () => {
  const t = setup();
  await t.start();
  t.advance(18);
  const view = await t.embed("unripe");
  assert.equal(view.phase, "idle");
  assert.equal(view.doneToday, 0);
  assert.equal(view.unripeToday, 1);
  assert.equal(view.taskText, "Write report"); // "One more" retries the same task
  assert.equal(view.taskCount, 0);
  assert.deepEqual(t.logLines(), [
    "- 09:18 🫑 Write report ([note](https://www.amplenote.com/notes/note-1)) 18m unfocused",
  ]);
  assert.equal(t.tasks["task-1"].completedAt, undefined);
  assert.equal(t.tasks["task-1"].content, "Write report");

  const again = await t.embed("again");
  assert.equal(again.phase, "work");
  assert.equal(again.taskCount, 0);
});

test("unripe pomodoros don't move the long-break cycle", async () => {
  const t = setup();
  const round = async action => {
    await t.start();
    t.advance(25);
    await t.embed("state");
    const view = await t.embed(action);
    if (action === "pack") await t.embed("stop");
    return view;
  };
  for (let i = 0; i < 3; i++) await round("pack");
  await round("unripe");
  const fourth = await round("pack");
  assert.equal(fourth.longBreak, true);
  assert.equal((fourth.endsAt - fourth.phaseStart) / MINUTE, 15);
});

test("not focused can be chosen from the time's-up alert, and counts paused time out", async () => {
  const t = setup();
  await t.start();
  t.advance(10);
  await t.embed("pause");
  t.advance(30);
  await t.embed("resume");
  t.app.alertResponse = "unripe";
  t.advance(15);
  await t.embed("state");
  await t.flush();
  assert.equal(t.plugin._state.phase, "idle");
  assert.equal(t.alerts[0].options.actions.at(-1).value, "unripe");
  assert.match(t.logLines()[0], /🫑 Write report .* 25m unfocused$/);
});

test("not focused only applies to a running pomodoro, and only once", async () => {
  const t = setup();
  await t.embed("unripe");
  assert.equal(t.logLines().length, 0);
  assert.equal(await t.plugin.appOption["Not focused 🫑"].check.call(t.plugin, t.app), false);

  await t.start();
  assert.equal(await t.plugin.appOption["Not focused 🫑"].check.call(t.plugin, t.app), true);
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  await t.embed("unripe"); // during the break
  await t.start();
  await Promise.all([t.embed("unripe"), t.embed("unripe")]);
  assert.equal(t.logLines().filter(line => line.includes("🫑")).length, 1);
  assert.equal(t.plugin._state.unripeToday, 1);
});

test("menu checks only look: they don't save, log or alert", async () => {
  const t = setup();
  await t.start();
  const saved = t.app.settings.pomoState;
  const check = name => t.plugin.appOption[name].check.call(t.plugin, t.app);
  t.advance(25);
  assert.deepEqual([check("Confirm done ✓"), check("Not focused 🫑"), check("Stop")], [true, true, true]);
  t.advance(10);
  assert.deepEqual([check("Confirm done ✓"), check("Not focused 🫑"), check("Stop")], [false, false, false]);
  assert.equal(t.app.settings.pomoState, saved);
  assert.equal(t.alerts.length, 0);
  assert.equal(t.logLines().length, 0);
});

test("the unripe count resets on a new day and shows in the sidebar", async () => {
  const t = setup();
  await t.start();
  await t.embed("unripe");
  const html = await t.plugin.renderEmbed(t.app);
  assert.match(html, /"unripeToday":1/);
  t.advance(24 * 60);
  assert.equal((await t.embed("state")).unripeToday, 0);
});

test("logs to today's Daily Jot even when it doesn't exist yet", async () => {
  const t = setup({ jot: null });
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  assert.equal(t.jotNote.exists, true);
  assert.equal(t.jotText(), "## Pomodoro Log\n- 09:25 🍅 Write report ([note](https://www.amplenote.com/notes/note-1)) 25m\n");
  assert.equal(t.alerts.filter(alert => /couldn't write/.test(alert.message)).length, 0);

  // The next pomodoro goes into the section that was just created.
  await t.embed("again");
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  assert.equal(t.logLines().length, 2);
});

// Makes app.alert wait until the test answers it, like a dialog left open.
function pendingAlerts(t) {
  const answers = [];
  t.app.alert = async (message, options) => {
    t.alerts.push({ message, options });
    return new Promise(resolve => answers.push(resolve));
  };
  return answers;
}

test("a stale time's-up alert doesn't act on a pomodoro started after it", async () => {
  const t = setup();
  t.addTask({ uuid: "task-2", content: "Other task" });
  const answers = pendingAlerts(t);
  await t.start();
  t.advance(25);
  await t.embed("state"); // the time's-up alert opens and stays open
  await t.embed("stop"); // discarded from the sidebar (or another device)
  await t.embed("start", "task-2");

  answers[0]("finish");
  await t.flush();
  assert.equal(t.plugin._state.phase, "work");
  assert.equal(t.plugin._state.task.uuid, "task-2");
  assert.equal(t.tasks["task-2"].completedAt, undefined);
  assert.equal(t.logLines().length, 0);
});

test("a time's-up alert still works for its own pomodoro after a while", async () => {
  const t = setup();
  const answers = pendingAlerts(t);
  await t.start();
  t.advance(25);
  await t.embed("state");
  t.advance(3);
  answers[0]("finish");
  await t.flush();
  await t.flush();
  assert.equal(t.plugin._state.phase, "break");
  assert.ok(t.tasks["task-1"].completedAt);
});

test("commands without the pomodoro they're meant for, or meant for an earlier one, are ignored in every phase", async () => {
  const t = setup();
  t.addTask({ uuid: "task-2", content: "Other task" });
  await t.start();
  const old = await t.embed("state");
  assert.equal((await t.plugin.onEmbedCall(t.app, "finish")).phase, "work"); // from an old sidebar, without a token
  await t.embed("stop"); // discarded, e.g. on another device
  const current = await t.embed("start", "task-2");
  const view = await t.embed("finish", old.token); // from a sidebar still showing the old pomodoro
  assert.equal(view.token, current.token);
  assert.equal(view.phase, "work");
  assert.equal(t.tasks["task-1"].completedAt, undefined);
  assert.equal(t.tasks["task-2"].completedAt, undefined);
  assert.equal(t.logLines().length, 0);
  await t.embed("stop");
  await t.start();

  t.advance(25);
  await t.embed("state");
  const firstBreak = await t.embed("pack");
  await t.embed("again");
  t.advance(25);
  await t.embed("state");
  await t.embed("pack"); // a second break
  assert.equal((await t.embed("stop", firstBreak.token)).phase, "break");

  await t.embed("stop");
  const taskOneIdle = await t.embed("state");
  await t.embed("start", "task-2");
  await t.embed("unripe"); // now idle with task-2
  const idle = await t.embed("again", taskOneIdle.token);
  assert.equal(idle.phase, "idle");
  assert.equal(idle.taskText, "Other task");
});

test("the pomodoro's own pause or stop doesn't act on its break, but the break's buttons do", async () => {
  const t = setup();
  await t.start();
  const work = await t.embed("state");
  await t.embed("finish");
  assert.equal((await t.embed("pause", work.token)).pausedRemaining, null);
  assert.equal((await t.embed("stop", work.token)).phase, "break");
  assert.equal((await t.embed("stop")).phase, "idle");
});

test("continuing a task doesn't overwrite a pomodoro started elsewhere while the task was looked up", async () => {
  const t = setup();
  await t.start();
  await t.embed("unripe");
  const getTask = t.app.getTask;
  t.app.getTask = async uuid => {
    saveNewerWork(t);
    return getTask(uuid);
  };
  const view = await t.embed("again");
  assert.equal(view.token, "NEW");
  assert.equal(JSON.parse(t.app.settings.pomoState).pomoId, "NEW");
});

test("continuing a task that can't be looked up says so and keeps the task", async () => {
  const t = setup();
  await t.start();
  await t.embed("unripe");
  t.app.getTask = async () => { throw new Error("offline"); };
  const view = await t.embed("again");
  assert.equal(view.phase, "idle");
  assert.equal(t.plugin._state.task.uuid, "task-1");
  assert.match(t.alerts.at(-1).message, /Couldn't look up that task \(offline\)/);
});

test("\"Discard and start\" asks again if the running pomodoro changed while the question was open", async () => {
  const t = setup();
  t.addTask({ uuid: "task-2", content: "Other task" });
  const answers = pendingAlerts(t);
  await t.start();
  const replacing = t.plugin.taskOption["🍅 Start Pomodoro"].call(t.plugin, t.app, { ...t.tasks["task-2"] });
  await t.flush();
  await t.embed("stop");
  await t.start(); // a new pomodoro on task-1
  const pomoId = t.plugin._state.pomoId;

  answers[0]("replace");
  await t.flush();
  assert.equal(t.alerts.length, 2); // asked again about the new pomodoro
  assert.equal(t.plugin._state.pomoId, pomoId);
  answers[1]("replace");
  await replacing;
  assert.equal(t.plugin._state.task.uuid, "task-2");
});

test("a stale break-over alert doesn't restart a different task", async () => {
  const t = setup();
  t.addTask({ uuid: "task-2", content: "Other task" });
  await t.start();
  t.advance(25);
  await t.embed("state");
  await t.embed("pack");
  const answers = pendingAlerts(t);
  t.advance(5);
  await t.embed("state"); // the break-over alert opens and stays open
  await t.embed("start", "task-2");
  await t.embed("stop");

  answers[0]("again");
  await t.flush();
  assert.equal(t.plugin._state.phase, "idle");
});

test("if the task can't be checked off, the pomodoro counts but the task stays open", async ctx => {
  ctx.mock.method(console, "error", () => {});
  for (const failure of [() => { throw new Error("offline"); }, () => false]) {
    const t = setup();
    t.app.updateTask = async () => failure();
    await t.start();
    t.advance(12);
    const view = await t.embed("finish");
    assert.equal(view.phase, "break");
    assert.equal(view.doneToday, 1);
    assert.equal(view.taskText, "Write report");
    assert.equal(t.plugin._count("task-1"), 1);
    assert.match(t.logLines()[0], / 12m$/); // no ✅
    assert.ok(t.alerts.some(alert => /couldn't be checked off/.test(alert.message)));
  }
});

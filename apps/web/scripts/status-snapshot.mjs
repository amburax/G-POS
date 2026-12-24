#!/usr/bin/env node
/**
 * Status snapshot for the G-POS control center.
 *
 * Writes apps/web/.status/status.json: git state, the latest result of each test suite, module
 * progress and open defect counts. It is run by `npm run status` and by the Claude Code Stop
 * hook after every turn, so it must be fast, must never fail the caller (always exits 0), and
 * must never touch a database, the network or any `.env` file. It only reads git and files.
 *
 * Test results come from the JSON reporters configured in the three vitest configs and in
 * playwright.config.ts (`.status/reports/<suite>.json`). A run of a few files overwrites the
 * report too, so a run with clearly fewer files than the largest run seen is marked `partial`.
 *
 * It also writes the G-POS control page's database documents (`.status/control/docs/`) from
 * qa-assessment/modules.json and control-data.json. `--plan` prints only the documents that changed
 * since the last push, as the files array of one db_write_files call; `--ack path=version ...`
 * records the versions that call returned, so unchanged documents are never sent again.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = path.resolve(WEB, "../..");
const OUT_DIR = path.join(WEB, ".status");
const REPORTS = path.join(OUT_DIR, "reports");
const REGISTRY = path.join(ROOT, "qa-assessment", "modules.json");
const quiet = process.argv.includes("--quiet");

function git(args, { raw = false } = {}) {
  try {
    const out = execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 });
    // Porcelain output starts with a status column that may be a space: trimming it would shift the path.
    return raw ? out.trimEnd() : out.trim();
  } catch {
    return null;
  }
}

/** Proposed features (prop) are outside scope until the Owner approves them, so they never count. */
const inScope = (tasks) => (tasks ?? []).filter((t) => !t.prop);

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function gitState() {
  const dirty = (git(["status", "--porcelain"], { raw: true }) ?? "")
    .split("\n")
    .filter(Boolean)
    .map((l) => l.slice(3));
  const upstream = git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  const unpushed = upstream ? Number(git(["rev-list", "--count", "@{u}..HEAD"]) ?? 0) : null;
  return {
    branch: git(["rev-parse", "--abbrev-ref", "HEAD"]),
    head: git(["rev-parse", "--short", "HEAD"]),
    subject: git(["log", "-1", "--format=%s"]),
    upstream,
    unpushed,
    dirtyCount: dirty.length,
    dirty: dirty.slice(0, 20),
  };
}

/** Vitest JSON reporter output (Jest-compatible shape). */
function fromVitest(r) {
  return {
    passed: r.numPassedTests ?? 0,
    failed: r.numFailedTests ?? 0,
    skipped: (r.numPendingTests ?? 0) + (r.numTodoTests ?? 0),
    total: r.numTotalTests ?? 0,
    files: r.numTotalTestSuites ?? (Array.isArray(r.testResults) ? r.testResults.length : 0),
    failedFiles: Array.isArray(r.testResults)
      ? r.testResults
          .filter((f) => f.status === "failed")
          .map((f) => path.relative(WEB, f.name ?? "").replaceAll("\\", "/"))
          .slice(0, 10)
      : [],
    at: r.startTime ? new Date(r.startTime).toISOString() : null,
  };
}

/** Playwright JSON reporter output. */
function fromPlaywright(r) {
  const s = r.stats ?? {};
  const failedSpecs = new Set();
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) if (spec.ok === false) failedSpecs.add(spec.file ?? suite.file);
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of r.suites ?? []) walk(suite);
  return {
    passed: s.expected ?? 0,
    failed: (s.unexpected ?? 0) + (s.flaky ?? 0),
    skipped: s.skipped ?? 0,
    total: (s.expected ?? 0) + (s.unexpected ?? 0) + (s.flaky ?? 0) + (s.skipped ?? 0),
    files: null,
    failedFiles: [...failedSpecs].filter(Boolean).slice(0, 10),
    at: s.startTime ? new Date(s.startTime).toISOString() : null,
  };
}

function tests(history) {
  const out = {};
  for (const suite of ["unit", "component", "integration", "e2e"]) {
    const raw = readJson(path.join(REPORTS, `${suite}.json`));
    if (!raw) {
      out[suite] = null;
      continue;
    }
    const t = suite === "e2e" ? fromPlaywright(raw) : fromVitest(raw);
    const size = t.files ?? t.total;
    const max = Math.max(history[suite] ?? 0, size);
    history[suite] = max;
    t.partial = size < max * 0.9;
    t.state = t.failed > 0 ? "Failed" : t.total === 0 ? "Empty" : "Passed";
    out[suite] = t;
  }
  return out;
}

function modules() {
  const reg = readJson(REGISTRY);
  if (!reg || !Array.isArray(reg.modules)) return { registry: null, list: [], defectsOpen: 0, tasksDone: 0, tasksTotal: 0 };
  const open = (d) => !["Fixed", "Verified", "Closed"].includes(d.status);
  const list = reg.modules.map((m) => {
    const tasks = inScope(m.tasks);
    return {
      id: m.id,
      name: m.name,
      status: m.status,
      done: tasks.filter((t) => t.done).length,
      total: tasks.length,
      defectsOpen: (m.defects ?? []).filter(open).length,
      blockers: (m.blockers ?? []).length,
    };
  });
  const sum = (k) => list.reduce((s, m) => s + m[k], 0);
  return {
    registry: path.relative(ROOT, REGISTRY).replaceAll("\\", "/"),
    registryUpdated: reg.updated ?? null,
    list,
    tasksDone: sum("done"),
    tasksTotal: sum("total"),
    defectsOpen: sum("defectsOpen"),
  };
}

/**
 * Documents for the tracker artifact, ready for one db_write_files call: `.status/sync/status-now.json`
 * (flat, so each figure on the page can be marked against one field) and one file per module.
 */
function writeSyncDocs(status) {
  const dir = path.join(OUT_DIR, "sync");
  const modDir = path.join(dir, "modules");
  fs.mkdirSync(modDir, { recursive: true });
  const flat = {
    at: status.at,
    branch: status.git.branch,
    head: status.git.head,
    subject: status.git.subject,
    unpushed: status.git.unpushed,
    dirtyCount: status.git.dirtyCount,
    tasksDone: status.modules.tasksDone,
    tasksTotal: status.modules.tasksTotal,
    defectsOpen: status.modules.defectsOpen,
  };
  for (const [suite, t] of Object.entries(status.tests)) {
    flat[`${suite}Passed`] = t ? t.passed : null;
    flat[`${suite}Failed`] = t ? t.failed : null;
    flat[`${suite}Total`] = t ? t.total : null;
    flat[`${suite}At`] = t ? t.at : null;
    flat[`${suite}State`] = t ? (t.partial ? `${t.state} (partial run)` : t.state) : "No report yet";
  }
  fs.writeFileSync(path.join(dir, "status-now.json"), JSON.stringify(flat));
  const reg = readJson(REGISTRY);
  const open = (d) => !["Fixed", "Verified", "Closed"].includes(d.status);
  for (const m of reg?.modules ?? []) {
    const tasks = inScope(m.tasks);
    const doc = {
      name: m.name,
      status: m.status,
      locked: m.locked ?? "",
      done: tasks.filter((t) => t.done).length,
      total: tasks.length,
      defectsOpen: (m.defects ?? []).filter(open).length,
      tasks,
      defects: m.defects ?? [],
      blockers: m.blockers ?? [],
      source: m.source ?? [],
      order: reg.modules.indexOf(m),
    };
    fs.writeFileSync(path.join(modDir, `${m.id}.json`), JSON.stringify(doc));
  }
}

/* ---------- G-POS control page (artifact cf. CLAUDE.md "Control center") ---------- */

const CONTROL = path.join(OUT_DIR, "control");
const CONTROL_DOCS = path.join(CONTROL, "docs");
const PUSHED = path.join(CONTROL, "pushed.json");
const CONTROL_DATA = path.join(ROOT, "qa-assessment", "control-data.json");
/** Collections the page itself writes after the first seed: never overwritten by a sync. */
const SEED_ONLY = new Set(["demo"]);

/** The page's feature state, from evidence. Keep in step with stateOf() in qa-assessment/control/index.html. */
export function stateOf(f) {
  if (f.prop) return "proposed";
  if (f.g === "approved") return "approved";
  if (f.t === "failed") return "failing";
  if (f.be === "na" && f.ui === "na") return f.t === "passed" ? "built" : f.b ? "blocked" : "planned";
  const started = [f.be, f.ui].some((v) => v === "done" || v === "part");
  if (!started) return f.b ? "blocked" : "planned";
  if (f.lib) return "logic";
  if (f.be === "part" || f.ui === "part") return "building";
  return f.t === "passed" ? "built" : "unproven";
}

function localDay(d = new Date()) {
  return d.toLocaleDateString("en-CA");
}

/** One plain object per database document, keyed "collection/id". */
function controlDocs(status) {
  const reg = readJson(REGISTRY);
  const data = readJson(CONTROL_DATA) ?? {};
  const docs = {};
  const counts = { total: 0 };
  const keep = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));
  (reg?.modules ?? []).forEach((m, order) => {
    const f = {};
    (m.tasks ?? []).forEach((t, o) => {
      if (!t.id) return;
      const feat = keep({
        n: t.t, o, be: t.be ?? "none", ui: t.ui ?? "none", t: t.test ?? "none", done: !!t.done, ref: t.ref,
        ev: t.ev, b: t.b, p: t.p, x: t.x, s: t.s, j: t.j, ch: t.ch, step: t.step, lib: t.lib, prop: t.prop,
      });
      f[t.id] = feat;
      if (!t.prop) {
        const s = stateOf(feat);
        counts[s] = (counts[s] ?? 0) + 1;
        counts.total += 1;
      }
    });
    docs[`modules/${m.id}`] = keep({ n: m.name, order, grp: m.grp, stage: m.stage, status: m.status, lock: m.locked, src: m.source ?? [], blockers: m.blockers ?? [], f });
    for (const d of m.defects ?? []) {
      docs[`defects/${d.id}`] = keep({
        title: d.title, severity: d.severity ?? "medium", repro: d.repro, module: m.id, feature: d.feature,
        stage: ["Fixed", "Verified", "Closed"].includes(d.status) ? "closed" : d.status === "Retest" ? "retest" : "open",
      });
    }
  });
  for (const key of ["decisions", "risks", "gates", "parking"]) {
    for (const row of data[key] ?? []) {
      const { id, ...rest } = row;
      docs[`${key}/${id}`] = rest;
    }
  }
  for (const row of data.demo ?? []) docs[`demo/${row.id}`] = { code: row.code, title: row.title, status: "untested" };
  docs[`days/${localDay()}`] = counts;
  docs["meta/map"] = {
    repo: status.git,
    tests: status.tests,
    stages: data.stages ?? [],
    suggest: data.suggest ?? [],
    updatedAt: status.at,
  };
  return docs;
}

// `updatedAt` is left out: it changes on every run, and a fresh timestamp alone is not a change
// worth a push.
const hash = ({ updatedAt: _ignored, ...doc }) => createHash("sha1").update(JSON.stringify(doc)).digest("hex");

/** Writes each document to its own file and a plan of the ones that changed since the last push. */
function writeControl(status) {
  const docs = controlDocs(status);
  fs.rmSync(CONTROL_DOCS, { recursive: true, force: true });
  const pushed = readJson(PUSHED) ?? {};
  const plan = [];
  for (const [key, doc] of Object.entries(docs)) {
    const file = path.join(CONTROL_DOCS, `${key}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(doc));
    const was = pushed[key];
    if (SEED_ONLY.has(key.split("/")[0]) ? !was : was?.h !== hash(doc)) {
      plan.push(was?.v ? { op: "set", path: key, file_path: file, ifVersion: was.v } : { op: "set", path: key, file_path: file });
    }
  }
  fs.writeFileSync(path.join(CONTROL, "plan.json"), JSON.stringify(plan));
  return plan;
}

/** `--ack collection/id=version ...` records what db_write_files stored, so the next plan skips it. */
function ack(pairs) {
  const pushed = readJson(PUSHED) ?? {};
  for (const pair of pairs) {
    const [key, v] = pair.split("=");
    const doc = readJson(path.join(CONTROL_DOCS, `${key}.json`));
    if (!key || !doc || !Number(v)) continue;
    pushed[key] = { v: Number(v), h: hash(doc) };
  }
  fs.mkdirSync(CONTROL, { recursive: true });
  fs.writeFileSync(PUSHED, JSON.stringify(pushed, null, 1));
}

try {
  if (process.argv.includes("--ack")) {
    ack(process.argv.slice(process.argv.indexOf("--ack") + 1));
    process.exit(0);
  }
  fs.mkdirSync(REPORTS, { recursive: true });
  const historyFile = path.join(OUT_DIR, "history.json");
  const history = readJson(historyFile) ?? {};
  const status = {
    at: new Date().toISOString(),
    git: gitState(),
    tests: tests(history),
    modules: modules(),
  };
  fs.writeFileSync(historyFile, JSON.stringify(history));
  fs.writeFileSync(path.join(OUT_DIR, "status.json"), JSON.stringify(status, null, 1));
  writeSyncDocs(status);
  const plan = writeControl(status);
  // `--plan` prints the files array for one db_write_files call (only the documents that changed).
  if (process.argv.includes("--plan")) console.log(JSON.stringify(plan));
  if (!quiet) {
    const t = status.tests;
    const line = (n) => (t[n] ? `${n} ${t[n].passed}/${t[n].total}${t[n].partial ? " (partial)" : ""}` : `${n} -`);
    console.log(
      `${status.git.branch}@${status.git.head} unpushed=${status.git.unpushed ?? "?"} dirty=${status.git.dirtyCount} | ` +
        ["unit", "component", "integration", "e2e"].map(line).join(" | ") +
        ` | modules ${status.modules.tasksDone}/${status.modules.tasksTotal} tasks, ${status.modules.defectsOpen} open defects`,
    );
  }
} catch (err) {
  if (!quiet) console.error(`status-snapshot: ${err?.message ?? err}`);
}
process.exit(0);

---
name: gpos-control
description: Use when a message comes from the G-POS control page ("G-POS control page jobs, batch ..." or "G-POS talk message ..."), when the Owner asks to sync status to that page, or at the end of any G-POS task (one sync).
---

# G-POS control page

The Owner runs the project from one artifact: **G-POS control**, slug `2cffe4d0-8cad-4f07-80be-cfdc3d46f640`, https://claude.ai/artifact/6ZHsn2LaGbuSTv1GLfH6vB. Its page source is `qa-assessment/control/index.html`. Use `edit_version` for small changes and `publish_files` for a whole new page.

## Where data lives

| Collection | Written by | Source of truth |
|---|---|---|
| `modules`, `defects`, `days`, `meta/map` | Claude, by sync | `qa-assessment/modules.json`, git, test reports |
| `decisions`, `risks`, `gates`, `parking` | Claude, by sync | `qa-assessment/control-data.json` |
| `jobs` | page creates drafts; Claude moves status | db |
| `talks`, `msgs` | page and Claude | db |
| `demo` | page (Owner clicks Works/Broken) | db, seeded once |

Change the repo file first, then sync. Never hand-edit a synced doc in the db: the next sync would overwrite it.

## A batch of jobs

1. Run `db_query` on `jobs` where `status == "queued"`. Work in the order the message lists them.
2. Before each job: `db_write` update `jobs/<id>` with `{status:"running", startedAt, updatedAt}` and its `ifVersion`.
3. Do the job by its type:
   - `verify`: write or run tests for the target. Tick the feature in `modules.json` (`done:true`, `test:"passed"`, `ev`) only when its test passes.
   - `build` / `fix`: change code. Every change maps to a module in `modules.json`. Follow CLAUDE.md Owner boundaries. For GST or CAP-02, set `needs-you`.
   - `decide`: in `control-data.json`, set the decision's `status:"answered"` and `answer` (the picked option, or the note). Remove the `b` field from features that wait only on it. Do not start building unless the job says so.
   - `approve`: in `control-data.json`, set the stage `g:"approved"` and `d` to today.
   - `scope`: for a proposed feature, delete its `prop` in `modules.json`. For a parking item, add it as a feature of the right module, remove it from `control-data.json`, and `db_write` delete `parking/<id>`.
   - `park`: add a row to `control-data.json` `parking`.
   - `defect`: add it to the module's `defects` in `modules.json` with `id, status:"Open", severity, feature, title, repro`.
   - `ask` / `do` / `reply`: answer in `result`. For a long answer, also open a talk.
   - Push, deploy, delete and any GST or CAP-02 change: never from the page. Set `needs-you` with `ask: "Say yes in the chat to ..."`.
4. After each job: update `jobs/<id>` with `{status:"done"|"failed"|"needs-you", result, commit, doneAt, updatedAt}`. `result` is one or two plain sentences. `commit` is the short hash, if there is one.
5. A Do-next job has key `sg-<id>`. When it is done, replace that suggestion in `control-data.json` `suggest` with the next most useful doable item. Keep 3.
6. Finish with **one sync**, then reply in the chat with one line.

## A talk message

Read the topic's `msgs`. Answer with `db_write`:
- set `msgs/M<Date.now() base36>`: `{talk, by:"claude", text, at, offer?}`. `text` is short Markdown: paragraphs, `-` lists, `**bold**`, backtick code, https links. `offer` is `[{title, type, target}]` and becomes "Add to outbox" buttons.
- update `talks/<id>`: `{waiting:"you", seen:false, lastAt, updatedAt}`.

## Sync

From `apps/web`:

1. `node scripts/status-snapshot.mjs --quiet --plan` prints the files array, listing only the changed documents.
2. Call `db_write_files` with that array as `files`, at most 50 per call.
3. `node scripts/status-snapshot.mjs --ack <path>=<version> ...` with the versions it returned, in order.

On a version conflict: `db_get` that doc, ack its version, and plan again. To report status, never re-read the QA registers: the page shows it.

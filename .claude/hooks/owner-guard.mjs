#!/usr/bin/env node
/**
 * Owner-boundary guard (Claude Code PreToolUse hook).
 *
 * The root CLAUDE.md forbids changes to CAP-02 bill numbering (`Store.nextBillSeq`, TSK-013B)
 * and to the statutory GST rules (TSK-018) without the Owner's approval. On their own those
 * lines are advice; this hook enforces them. It blocks (exit 2) any Edit / Write / MultiEdit /
 * NotebookEdit, and any Bash / PowerShell command that writes, which touches that code.
 * Only code inside the repository counts (docs, notes and memory may name the protected
 * symbols freely). The guard also protects itself and the project settings that load it.
 *
 * Unlock: the Owner (never Claude) creates `.claude/owner-unlock` containing the word `CAP-02`,
 * `GST` and/or `GUARD`. An unlock lasts 12 hours from the file's last change, then the guard
 * closes again. The guard refuses every attempt by Claude to create, edit or delete that file.
 *
 * Fails open on unreadable input so a malformed event never blocks all work.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const UNLOCK_FILE = path.join(ROOT, ".claude", "owner-unlock");
const UNLOCK_HOURS = 12;
const CODE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|prisma|sql)$/i;
const SELF = [".claude/hooks/owner-guard.mjs", ".claude/settings.json"];

const RULES = [
  {
    key: "CAP-02",
    why: "CAP-02 bill numbering (Store.nextBillSeq, TSK-013B) awaits CA and Owner sign-off.",
    files: [],
    tokens: ["nextBillSeq"],
  },
  {
    key: "GST",
    why: "Statutory GST rules (TSK-018: backward tax extraction, apparel slabs, Rule 46(b)) await CA certification.",
    files: ["apps/web/src/server/sales/saleTotals.ts", "apps/web/src/server/tax/taxSettings.ts"],
    tokens: ["apparelSlabRateBp", "Rule 46", "46(b)"],
  },
];

const WRITE_VERB =
  /(\bsed\s+-i|\bperl\s+-i|Set-Content|Add-Content|Out-File|Move-Item|Remove-Item|Copy-Item|Rename-Item|\bmv\s|\bcp\s|\brm\s|\btee\s|\btruncate\s|git\s+(checkout|restore|apply|am|stash\s+pop)|WriteAll(Text|Lines|Bytes))/i;

function unlocked(key) {
  try {
    const stat = fs.statSync(UNLOCK_FILE);
    if (Date.now() - stat.mtimeMs > UNLOCK_HOURS * 3600_000) return false;
    return fs.readFileSync(UNLOCK_FILE, "utf8").toUpperCase().includes(key.toUpperCase());
  } catch {
    return false;
  }
}

function rel(p) {
  if (!p) return "";
  const abs = path.isAbsolute(p) ? p : path.join(ROOT, p);
  return path.relative(ROOT, abs).replaceAll("\\", "/");
}

/** Repository code that the token rules apply to: inside the repo, not under .claude/, a code file. */
function isRepoCode(file) {
  return !!file && !file.startsWith("..") && !path.isAbsolute(file) && !file.startsWith(".claude/") && CODE_EXT.test(file);
}

function block(reason) {
  process.stderr.write(
    `BLOCKED by owner-guard: ${reason}\n` +
      "This is an Owner boundary from CLAUDE.md. Stop and ask the Owner. Only the Owner can unlock it, " +
      "by creating .claude/owner-unlock containing CAP-02, GST or GUARD (valid 12 hours).\n",
  );
  process.exit(2);
}

function editedText(tool, input) {
  if (tool === "Edit") return [input.old_string, input.new_string];
  if (tool === "MultiEdit") return (input.edits ?? []).flatMap((e) => [e.old_string, e.new_string]);
  if (tool === "Write") return [input.content];
  if (tool === "NotebookEdit") return [input.new_source];
  return [];
}

/** For a whole-file Write, only lines with a token that differ from the file on disk count. */
function changedTokenLines(file, content, token) {
  const pick = (text) =>
    String(text ?? "")
      .split(/\r?\n/)
      .filter((l) => l.includes(token))
      .map((l) => l.trim())
      .join("\n");
  let before = "";
  try {
    before = fs.readFileSync(path.join(ROOT, file), "utf8");
  } catch {
    /* new file */
  }
  return pick(before) !== pick(content);
}

let event;
try {
  event = JSON.parse(fs.readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}
const tool = event.tool_name ?? "";
const input = event.tool_input ?? {};

if (["Edit", "MultiEdit", "Write", "NotebookEdit"].includes(tool)) {
  const file = rel(input.file_path ?? input.notebook_path);
  if (file.startsWith(".claude/owner-unlock")) block("only the Owner may create or change .claude/owner-unlock.");
  if (SELF.includes(file) && !unlocked("GUARD")) block(`${file} loads or is the Owner guard; changing it needs the Owner (GUARD unlock).`);
  if (isRepoCode(file)) {
    for (const rule of RULES) {
      if (unlocked(rule.key)) continue;
      if (rule.files.some((f) => f.toLowerCase() === file.toLowerCase())) block(`${file} is protected. ${rule.why}`);
      for (const token of rule.tokens) {
        const hit =
          tool === "Write"
            ? changedTokenLines(file, input.content, token)
            : editedText(tool, input).some((t) => String(t ?? "").includes(token));
        if (hit) block(`this change touches "${token}" in ${file}. ${rule.why}`);
      }
    }
  }
} else if (tool === "Bash" || tool === "PowerShell") {
  const cmd = String(input.command ?? "");
  if (/owner-unlock/i.test(cmd)) block("only the Owner may create, change or delete .claude/owner-unlock.");
  if (!unlocked("GUARD") && /owner-guard\.mjs|\.claude[\\/]settings\.json/i.test(cmd) && WRITE_VERB.test(cmd))
    block("this command may change the Owner guard or the settings that load it.");
  for (const rule of RULES) {
    if (unlocked(rule.key)) continue;
    const names = [...rule.files.map((f) => path.basename(f)), ...rule.tokens];
    for (const name of names) {
      if (!cmd.includes(name)) continue;
      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const redirect = new RegExp(`>\\s*\\S*${esc}`);
      if (WRITE_VERB.test(cmd) || redirect.test(cmd)) block(`this command may write to protected code ("${name}"). ${rule.why}`);
    }
  }
}
process.exit(0);

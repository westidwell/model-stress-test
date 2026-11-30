// Saves each test session as one JSON file in data/sessions/.
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.js";

const dir = () => path.join(DATA_DIR, "sessions");
const safeId = (id) => /^[\w-]{6,60}$/.test(String(id));

export function saveSession(session) {
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = path.join(dir(), `${session.id}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(session, null, 2));
  fs.renameSync(tmp, path.join(dir(), `${session.id}.json`));
}
export function loadSession(id) {
  if (!safeId(id)) return null;
  try { return JSON.parse(fs.readFileSync(path.join(dir(), `${id}.json`), "utf8")); } catch { return null; }
}
export function listSessions() {
  let files = [];
  try { files = fs.readdirSync(dir()).filter((f) => f.endsWith(".json")); } catch { return []; }
  return files
    .map((f) => loadSession(f.replace(/\.json$/, "")))
    .filter(Boolean)
    .map((s) => ({ id: s.id, startedAt: s.startedAt, finishedAt: s.finishedAt, mode: s.mode, status: s.status,
      setups: s.setups.length, runs: s.runs.length, hard: s.task?.id === "hard" }))
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
}

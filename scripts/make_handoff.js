// Refreshes the handoff package: npm run handoff
// The handoff folder is a self-contained kit for running the same test in any
// other harness (another vendor's model, another agent). It needs its own copy
// of the task and the grader, so this script copies them from the main tool.
// A test fails if the copies ever drift from the originals.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadTask } from "../src/config.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "handoff");
const task = loadTask("standard");
const hard = loadTask("hard");

fs.mkdirSync(path.join(out, "grader"), { recursive: true });
fs.mkdirSync(path.join(out, "answers"), { recursive: true });
// The exact messages the main tool sends. The whole file is the prompt.
fs.writeFileSync(path.join(out, "TASK_PROMPT.md"), task.prompt);
fs.writeFileSync(path.join(out, "TASK_PROMPT_HARD.md"), hard.prompt);
fs.copyFileSync(path.join(root, "src", "scorer.js"), path.join(out, "grader", "scorer.js"));
fs.copyFileSync(path.join(root, "tests", "fixtures", "answer_key.json"), path.join(out, "grader", "answer_key.json"));
fs.copyFileSync(path.join(root, "tests", "fixtures", "hard", "answer_key.json"), path.join(out, "grader", "answer_key_hard.json"));
fs.writeFileSync(path.join(out, "grader", "task.json"), JSON.stringify({ name: task.name, hash: task.hash }, null, 2) + "\n");
fs.writeFileSync(path.join(out, "grader", "task_hard.json"), JSON.stringify({ name: hard.name, hash: hard.hash }, null, 2) + "\n");
console.log(`Handoff package refreshed in ${out} (standard task ${task.hash}, hard task ${hard.hash}).`);

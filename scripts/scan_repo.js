// Safety scan: npm run scan
// Looks through every file that would be uploaded to GitHub for anything that
// looks like an API key or password. It also checks for any private words you
// list, one per line, in config/private_terms.local.txt (that file stays on
// this computer and is never uploaded).
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let files;
try {
  files = execSync("git ls-files --cached --others --exclude-standard", { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
} catch {
  console.error("This scan needs git. Install git and run it from the project folder.");
  process.exit(2);
}

const SECRET_PATTERNS = [
  { name: "Anthropic API key", re: /sk-ant-[A-Za-z0-9_-]{20,}/g },
  { name: "generic secret key", re: /\bsk-[A-Za-z0-9]{32,}\b/g },
  { name: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g },
  { name: "AWS access key", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: "key assigned in a file", re: /ANTHROPIC_API_KEY\s*=\s*["']?[A-Za-z0-9_-]{20,}/g },
];
let terms = [];
try {
  terms = fs.readFileSync(path.join(root, "config", "private_terms.local.txt"), "utf8")
    .split("\n").map((t) => t.trim()).filter((t) => t && !t.startsWith("#"));
} catch { /* optional file */ }

const hits = [];
for (const rel of files) {
  if (rel === "package-lock.json") continue;
  let text;
  try { text = fs.readFileSync(path.join(root, rel), "utf8"); } catch { continue; }
  for (const { name, re } of SECRET_PATTERNS) {
    for (const m of text.matchAll(re)) hits.push(`${rel}: looks like a ${name} (${m[0].slice(0, 10)}...)`);
  }
  const lower = text.toLowerCase();
  for (const t of terms) if (lower.includes(t.toLowerCase())) hits.push(`${rel}: contains a private term from your list`);
}

console.log(`Scanned ${files.length} files for keys${terms.length ? ` and ${terms.length} private terms` : ""}.`);
if (hits.length) {
  console.error("Found problems:\n  " + hits.join("\n  "));
  process.exit(1);
}
console.log("Clean. No keys or private terms found.");

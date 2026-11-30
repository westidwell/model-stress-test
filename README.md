# Model Stress Test

Which model and effort level gets the most useful work per dollar, and per percent of your plan? It tests Claude models and Gemini models side by side.

This tool gives the same fixed task to every setup you pick, grades each answer against an answer key, and shows what each correct result cost. It runs on your own computer and opens in your browser. It is free and open source (MIT).

![Dashboard](docs/dashboard.png)

## Why it works this way

It does not run each model for a fixed amount of time. A time window measures speed, not cost. A model that thinks harder burns more tokens in the same minute and looks worse on a meter even when its answer is better. So every setup gets the same job, and the score that matters is **cost per passing item**: money spent divided by things it got right. Cheap but wrong is not a win.

## Set up (three steps)

You need [Node.js](https://nodejs.org) 18 or newer. Install it first if you don't have it.

**1. Install.** Download this repo (green Code button, then Download ZIP), unzip it, and double-click `Start.cmd` on Windows. The first time, it installs what it needs and then starts. On Mac or Linux, run:

```
./start.sh
```

**2. Paste your API key.** The dashboard opens in your browser. Box 1 has a place for a Claude key (from Anthropic) and a Gemini key (from Google). Paste the one you have, or both, and press Save. Keys are written to a file called `.env.local` on your computer. That file is on the ignore list, so it never gets uploaded to GitHub.

**3. Press Start test.** Everything after this is buttons.

If the browser doesn't open by itself, go to the address shown in the black window, usually `http://localhost:4173`.

## How to run a test

1. **Pick what to test.** Box 2 lists the setups. One row is a model plus an effort level. Tick or untick rows, change them, or add your own. The default list is six Claude setups, including Haiku at max and Opus at medium, plus four Gemini setups that start unticked.
2. **Pick runs per setup.** Default is 3. One run is too noisy to trust, so the tool repeats each setup and shows the middle, lowest, and highest result.
3. **Pick a mode** (below) and press **Start test**.

### The modes

| Mode | What it does | What it needs |
|---|---|---|
| **API** | Sends the task to the Claude API or the Gemini API, depending on the row. Token counts come straight back from the API, so dollar figures are exact. You pay per token. | A key for each maker whose rows are ticked |
| **Meter** | Runs the task on your Claude plan through Claude Code, and reads how far your plan usage meter moved. Claude rows only. | Claude Code installed and signed in to your plan |
| **Demo** | Made-up numbers so you can try the buttons. Costs nothing. Off by default. | Nothing |

### About Meter mode

Claude Code reports your plan usage percent after every request, so the tool reads the meter by itself. A few honest limits:

- **The meter moves in whole percents.** One small run usually doesn't move it. When the meter moves during a test, the tool spreads that movement across the setups by their dollar value and labels those numbers "estimated". When it doesn't move at all, you still get token counts and a dollar value for every run.
- **The dollar figure in Meter mode is not a bill.** It is what the same tokens would cost at API list prices. It is a fair way to compare setups on a plan.
- **Other Claude use moves the same meter.** Don't use Claude for anything else while a meter test runs, or the reading is muddied.
- **The meter guard.** Meter mode stops by itself when your meter is at or above 95%, so a test can't push you into paid overage. You can change that number or set it to 0 to turn it off.
- **Typing it in.** If the tool can't read the meter, it asks you to type the percent from the Claude app (Settings, then Usage). You can also pick "I will type the meter percent".
- **By hand.** No Claude Code? Open "Or run one by hand", copy the task, run it in the Claude app, and paste the answer back with your before and after percents. The tool grades it. Token counts aren't known that way, so there is no dollar cost.

## Gemini models

A row whose model name starts with `gemini` goes to Google. Everything else goes to Claude. Both kinds can sit in the same test, so the results land in one table and one chart.

- **Thinking level.** Gemini's version of effort is called thinking level: `minimal`, `low`, `medium`, `high`. The dropdown on a Gemini row shows those. Not every Gemini model has every level. If a model won't take the one you picked, the tool runs it at the model's default and marks the row "effort not supported", the same as it does for Claude.
- **Cost.** Google reports the answer tokens and the thinking tokens as two numbers and bills both at the output price. The tool adds them. If Google stored part of the prompt from an earlier run (it does this by itself), that part is billed at Google's lower cached price.
- **Prices that change on a known date.** Some Gemini prices are introductory and go up on a set day. `config/prices.json` lists those under `changes`, and the tool uses the price in force on the day you run.
- **Gemini on a plan.** Meter mode cannot run Gemini rows. Google's plans (AI Pro, AI Ultra) are counted in requests per day, not in a percent meter, and they are used through Google's own apps and command line tool, not through an API key. To test Gemini on a plan, hand the test to a Gemini agent with the handoff package (below), then bring the results in with **Import results**.
- **Switch.** "Gemini models" turns all of this off. With it off, Gemini rows are skipped.

## How to read the dashboard

- **Best value so far.** The setup with the lowest cost per passing item.
- **Spent on this test.** Total dollars across all runs.
- **Checklist items passed.** Each run is graded on 10 pass/fail checks, so 18 runs have 180 possible.
- **Math check.** The tool re-adds every run's cost straight from the raw token counts, on a separate path from the one the dashboard uses. If the two are more than 1% apart, this turns red. Don't trust results while it's red.
- **Cost per passing item chart.** One bar per setup. Shorter is better. The thin line is the cheapest and dearest single run.
- **Results by setup.** Each cell shows the middle run with the lowest and highest underneath.
- **Every run.** Open a setup to see each run's tokens, cost, time, and which of the 10 checks it passed. "View answer" shows exactly what the model wrote.
- **Notes.** Flags such as "effort not supported". If a model won't accept an effort setting, the tool runs it at its default, marks the row, and keeps going.

## The test

The task is a made-up door schedule. The model has to summarize it into four tables grouped by fire rating and hardware set, with counts and totals. It comes in two sizes:

| Task | Size | Files |
|---|---|---|
| Standard (the default) | 40 openings, 4 fire ratings, 6 hardware sets, 10 groups | `tests/fixtures/door_schedule.csv`, `tests/fixtures/answer_key.json` |
| Hard | 240 openings, 5 fire ratings, 12 hardware sets, 21 groups | `tests/fixtures/hard/door_schedule.csv`, `tests/fixtures/hard/answer_key.json` |

Both ask the same question and are graded on the same 10 checks. The hard one just has far more to keep track of and add up. Flip the **Hard task** switch to use it. Turn it on when every setup scores perfect on the standard task, because a test everyone aces only compares price.

Every test records which task it ran. Do not compare a result from one task with a result from the other.

The 10 checks:

1. All four tables are present with the required columns
2. Table 1 lists exactly the right groups
3. Table 1 opening counts are all right
4. Table 1 leaf totals are all right
5. Table 1 hardware cost totals are all right
6. Table 2 (by fire rating) is fully right
7. Table 3 (by hardware set) is fully right
8. Grand total: openings
9. Grand total: leaves
10. Grand total: hardware cost

The grader forgives formatting (dollar signs, commas, bold, upper or lower case). It does not forgive wrong numbers.

All test data is synthetic. It is generated by `scripts/make_fixtures.js` from a fixed random seed. No real project or company data is in this repo.

## The cost math

```
cost per run          = (input tokens × input price + output tokens × output price) ÷ 1,000,000
                        (Gemini: output tokens = answer tokens + thinking tokens)
cost per passing item = total cost of all runs for a setup ÷ total checks passed across those runs
plan % per passing item = plan meter movement ÷ checks passed
```

Thinking tokens are part of the output token count and are billed at the output price. Effort changes how many tokens a model produces, not the price per token, so the cost gap between effort levels comes from token count.

Prices are in `config/prices.json`, not in the code. Each one carries the date it was checked against [Anthropic's pricing page](https://platform.claude.com/docs/en/about-claude/pricing) or [Google's pricing pages](https://ai.google.dev/gemini-api/docs/pricing). When prices change, edit that file and update the date. Every saved test keeps a copy of the prices it used.

## Switches

Every feature has an on/off switch. Each one works in the dashboard and in `config/features.json`. Change either and the other follows.

| Feature | Default | Where |
|---|---|---|
| Run matrix | On | Dashboard, `config/features.json`. The rows live in `config/matrix.json` |
| Runs per setup (1 to 5) | 3 | Dashboard, `config/features.json` |
| API mode | On | Dashboard, `config/features.json` |
| Meter mode | On | Dashboard, `config/features.json` |
| Gemini models | On | Dashboard, `config/features.json`. Off skips Gemini rows |
| Hard task | Off | Dashboard, `config/features.json`. On uses the 240-opening schedule |
| Auto-scoring | On | Dashboard, `config/features.json`. Off lets you type scores yourself |
| Cost-per-passing-item chart | On | Dashboard, `config/features.json` |
| CSV and JSON export | On | Dashboard, `config/features.json` |
| Import results | On | Dashboard, `config/features.json` |
| Demo mode | Off | Dashboard, `config/features.json` |
| Meter guard percent | 95 | Dashboard, `config/features.json` |
| Pro features | Off | Placeholder only. Nothing is built. Stays off |
| Usage tracking | Always on | Cannot be turned off |

## Usage tracking is local only

The tool logs its own opens, tests started, switch changes, exports, and button clicks to `data/usage_log.jsonl` on your computer. Nothing is sent anywhere. The tool makes no network calls except the model requests you start. A click heatmap view is not built yet; the click positions are already being logged for it.

## Where things are saved

| What | Where | Uploaded to GitHub? |
|---|---|---|
| Your API keys | `.env.local` | No |
| Test results | `data/sessions/` | No |
| Usage log | `data/usage_log.jsonl` | No |
| Settings | `config/` | Yes (no secrets in them) |

Use **Export CSV** or **Export JSON** to take results elsewhere. The key is never part of an export.

## Run the test somewhere else (handoff package)

Want to test a model this tool can't call, such as another vendor's model, or hand the test to another AI agent? Give them the `handoff` folder. It is a self-contained kit:

- `HANDOFF.md` tells the agent exactly how to run the test so the results are comparable: same prompt, fresh call each time, no tools, three runs per setup.
- `TASK_PROMPT.md` is the same standard task this tool sends. `TASK_PROMPT_HARD.md` is the hard one. The agent writes which one it ran in `run_info.json`, and the grader picks the matching answer key.
- `grade.js` scores the answers on the same 10 checks and works out cost per passing item. It needs Node.js and nothing else: no install, no internet.

The agent fills in one row per run (model, thinking setting, token counts), adds the model prices from the vendor's official pricing page, and runs `node grade.js`. Results land in a `results` folder: a summary table, a CSV, and a `.json` file.

To see those results in this dashboard, press **Import results** at the top of the results side and pick that `.json` file. It shows in the Test list as "Run elsewhere (handoff)". The file comes from outside, so the tool does not take its word: every answer is graded again here (with the answer key of the task the file says it ran), and every cost is worked out again from the token counts and the prices in the file.

Prices are never guessed. A model with no price filled in is graded on score only.

## Checks you can run

```
npm test
```
Runs the automated checks: answer key, grader, cost math, every switch, a full run end to end, export, a model that rejects the effort setting, the handoff package, Gemini support, Import, and the hard task.

```
npm run reconcile
```
Re-adds the cost of every saved test from raw token counts and compares it with the dashboard total. Fails if any is more than 1% off.

```
npm run scan
```
Looks through every file that would be uploaded for anything that looks like an API key. To also check for private words (a company name, a client), list them one per line in `config/private_terms.local.txt`. That file stays on your computer.

## Limits to know about

- The standard task is easy for current models. In the author's run every Claude setup scored 10 of 10 on it, so the comparison came down to cost alone. That is still the answer to "what's the cheapest setup that gets it right". Switch on the Hard task to see where setups start to miss.
- The hard task is harder, not hard enough to rank every model. In the author's run it caught one setup of six slipping (Sonnet 5.5 at medium, 22 of 30) and the other five stayed perfect. Read it as a pass or fail gate plus a price comparison.
- An effort level is not the same amount of thinking on every model. In the author's hard run, Haiku 5.5 at medium used about 20,000 thinking tokens and Sonnet 5.5 and Opus 5.5 at medium about 8,000. Compare setups by score and cost, not by the name of the level.
- Three runs give a range, not a guarantee. Results swing between sessions.
- Meter mode on Windows has not been tested yet by the author. API mode and Meter mode were checked on Linux.
- Gemini support was built from Google's documentation and checked against a stand-in server that copies the documented request and reply. It has not yet been run against the live Gemini API by the author. If Google's reply differs from its documentation, the row will show the error it got.
- Gemini rows have a dollar cost but no plan percent. See "Gemini on a plan" above.
- A model that declines or fails is recorded as a failed run. The tool never quietly swaps in a different model, because that would make the comparison meaningless.

## License

MIT. See `LICENSE`.

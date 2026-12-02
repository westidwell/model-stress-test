# Build log

Decisions are written here when they are made: what was decided, why, and what was rejected.

## Agent runs and effort levels

| When (UTC) | Agent | Effort | What it did |
|---|---|---|---|
| 2026-11-28 02:06 | Claude Opus 5.5 | default | Read the spec, asked setup question 1. The session started on Opus because Fable could not be selected from inside the session. |
| 2026-11-28 02:14 onward | Claude Fable 5.2 | high | The whole build, after the owner switched the session to Fable. No sub-agents were used. No step-up to xhigh was needed (see Milestone checks). |
| 2026-11-28 19:15 | Claude Fable 5.2 | high | v1.1.0: the handoff package (run the test in another harness). No sub-agents. |
| 2026-11-30 19:16 | Claude Fable 5.2 | high | v1.2.0: Gemini models in API mode, and the Import button. One helper agent was used only to fetch and read Google's documentation pages, because this build environment could not open them directly. |
| 2026-11-30 20:05 | Claude Fable 5.2 | high | v1.3.0: the first real six-setup run on the owner's plan, then the hard task built in answer to what that run showed. No sub-agents. |

## Answers to the open questions

Owner said "both" to question 1, then "use defaults" for the rest.

1. Measurement mode at launch: **both** API mode and Meter mode.
2. Repo name: **model-stress-test**.
3. License: **MIT**.
4. Test task: **synthetic door schedule**.

## Decisions

**1. Meter mode reads the plan meter automatically.**
The spec said code can't read the plan meter and the owner would type it. The owner pushed back. Checked: Claude Code, run headless (`claude -p --output-format stream-json`), emits a `rate_limit_event` after each request with `utilization` for the plan window. Verified live on 2026-11-27 with real readings. So Meter mode runs each test through Claude Code and reads the meter itself.
Rejected: an undocumented usage web endpoint that needs the stored login token (fragile, and touches credentials). Kept as fallbacks: typing the percent in, and a paste-by-hand run, which is the spec's original Meter mode.

**2. The meter reads in whole percents, so small runs show 0.**
Observed: `utilization` comes back as 0.97, 0.98, and so on. One short run doesn't move it. Decision: record the before and after reading for every run; when the meter moves during a session, spread that movement across setups by dollar value and label it "estimated"; always show token counts and the list-price dollar value as well.
Rejected: repeating each setup until the meter ticks (could burn a lot of plan for one number).

**3. Meter guard, default 95%.**
Not in the spec. Added because a meter test on a nearly used-up plan can tip into paid overage. Meter mode refuses to start, or stops, when the reading is at or above the guard. Adjustable; 0 turns it off. Verified live: with the meter at 99% the run stopped before spending anything.

**4. Node.js, with one dependency: Anthropic's official SDK.**
Why: one install step, a start file to double-click, and the SDK is the supported way to call the API. The dashboard is plain HTML, CSS and JavaScript with no build step and no CDN, so it works offline.
Rejected: Python (a second runtime to install on Windows), a zero-dependency raw-HTTP client (the official SDK handles retries, streaming and typed errors), React or a chart library (not needed for one page and one bar chart).

**5. Existing tools searched before building (GitHub, 2026-11-27).**
Found: Claude Code usage monitors (Claude-Code-Usage-Monitor, codeburn, toktrack, CodexBar, claude-hud), local cost-tracking proxies (tokview, inferock-bench), price registries (LiteLLM's `model_prices_and_context_window.json`, modelfax), and eval frameworks such as promptfoo.
None runs the same fixed task across model and effort setups and reports cost per passing item. The monitors report usage after the fact; the eval frameworks are much larger than this job and need config files a non-coder would not write.
Reused as ideas, no code copied: prices in a dated JSON file (LiteLLM), and reading usage from Claude Code's own output (the monitors).

**6. Effort setting.**
Per Anthropic's docs, effort is sent as `output_config: { effort }` and accepts low, medium, high, xhigh, max. All four models in the default matrix accept it, including Haiku 5.5 (default medium). The tool still does not assume: if the API rejects a request that carried an effort setting, it retries once without it. If that works, the row is marked "effort not supported" and the run counts at the model's default. If it fails again, the real error is shown. No error-message text matching is used.

**7. Thinking tokens.**
Confirmed from live responses: `usage.output_tokens` includes thinking tokens, and the breakdown is in `usage.output_tokens_details.thinking_tokens`. A real Haiku 5.5 medium run showed 4,213 output tokens, 3,500 of them thinking. Cost uses `output_tokens`, so thinking is billed once, at the output price.

**8. Prices.**
Pulled from Anthropic's pricing page on 2026-11-27 and stamped in `config/prices.json`: Haiku 5.5 $0.10 / $0.50 (up to 100,000 prompt tokens; $0.50 / $2.50 above), Sonnet 5.5 $2 / $10, Opus 5.5 $4 / $20, Fable 5.2 $8 / $40. The spec's starting Haiku price was right. Cache prices are in the file too, because Claude Code caches its own setup text in Meter mode. Each saved session keeps a copy of the prices it used, so old results don't change when the file is edited.

**9. No automatic fallback to another model.**
Anthropic's guidance for these models is to turn on server-side fallbacks so a declined request is answered by another model. Left off on purpose: in a benchmark, a different model answering would be counted under the wrong name. A declined run is recorded as failed.

**10. Scoring.**
Ten pass/fail checks against the answer key. The model is asked for four markdown tables with fixed headers so the grader can read them. The grader forgives formatting and is strict on numbers. Rejected: asking the model for JSON (the spec asks for a table) and using a second model as judge (costs money and adds noise).

**11. Runs go three at a time in API mode, one at a time in Meter mode.**
API runs are independent, so running a few together saves time. Meter runs must be one at a time or the meter readings can't be matched to a run.

**12. Demo mode, off by default.**
Not in the spec. Added so the dashboard can be tried with no key and no spend, and so the end-to-end checks can run without calling a model. Demo results are labelled on screen and in export file names.

**13. Local server safety.**
The server listens on this computer only. It rejects requests addressed to any other host name, and button actions need a header a web page on another site can't send. The key is saved with owner-only file permissions and is never sent back to the page.

**14. Click heatmap deferred.**
The spec allows this. Click targets and positions are logged now; the heatmap picture is not built.

**15. Private-term scan uses a local list.**
The repo scan checks for key-shaped strings. A list of private words to check for lives in `config/private_terms.local.txt`, which is ignored by git, so the list itself is never published.

**16. Handoff package (v1.1.0).**
The owner asked for a kit to hand to a Gemini agent so it can run the same test in its own harness. Added the `handoff` folder: instructions written for an agent, the exact task prompt, fill-in files for runs and prices, and a grader with no dependencies. `npm run handoff` copies the task and the scoring code into it, and a test fails if those copies drift from the originals.
Why a kit and not a built-in Gemini mode: the kit works today in any harness and for any vendor, and spends nothing here. A built-in Gemini mode is planned separately.
Choices: the model's thinking setting is recorded as free text, because other vendors name it differently. The agent must say whether its output token count already includes thinking tokens, because vendors report that differently and it changes the cost; the grader refuses to guess. No prices are shipped for other vendors: the agent copies them from the official pricing page with the date, and a model with no price is graded on score only. The grader checks that the task prompt was not edited.
The grader writes its results in the same format the dashboard saves, so a handoff run opens in the dashboard and passes the same math check.
No on/off switch: the kit runs outside the tool, so there is nothing in the tool to switch.
Rejected: shipping a second copy of the grader in another language (two graders can disagree), and an import button in the dashboard (deferred to the Gemini mode work).

**17. Gemini models run in API mode, next to Claude (v1.2.0).**
The owner chose this on 2026-11-28 and asked for it to start after the plan reset. The plan meter was read first: 1%, no overage.
How it works: a model name that starts with `gemini` is sent to Google's Gemini API; everything else goes to Claude. Both can be in one test. The Gemini calls use plain HTTPS with no added library, so the tool still has one dependency.
What was checked in Google's documentation on 2026-11-30 (ai.google.dev): the address (`/v1beta/models/{model}:generateContent`), the key header (`x-goog-api-key`), the thinking setting (`generationConfig.thinkingConfig.thinkingLevel`, values minimal, low, medium, high, with some models not taking minimal), and the token report (`promptTokenCount`, `candidatesTokenCount`, `thoughtsTokenCount`, `cachedContentTokenCount`, `totalTokenCount`). Google's thinking page says "response pricing is the sum of output tokens and thinking tokens", so the tool adds the two.
Guard: the documentation does not say in so many words that the answer count leaves out thinking. So the tool checks the API's own total on every run. If the total only adds up when the answer count already holds the thinking, it does not add thinking a second time, and it says so on the row.
Each maker has its own effort levels. The tool does not map Claude's xhigh or max onto Gemini, because that would be a guess. A level the maker does not have falls back to medium in the setup list; a level one model does not take is retried without it and flagged, the same rule as for Claude.
Sampling settings and an output limit are not sent to Gemini: Google's guidance for its current models is to leave them out.
Rejected: Google's SDK (a second dependency for one call), the newer Interactions API (its token report is not shown in the pages read), and streaming (not needed to read the final counts).

**18. Gemini prices, and prices that change on a date.**
From Google's pages on 2026-11-30: Gemini 3.1 Flash-Lite $0.25 / $1.50, Gemini 3.5 Flash $1.50 / $9.00, Gemini 3.1 Pro preview $2 / $12 (double-priced tier above 200,000 prompt tokens), Gemini 3.8 Flash $0.75 / $3.75 introductory through 2026-12-31 then $1.50 / $7.50, Gemini 4 Argon $2 / $10 introductory through 2026-11-30 then $4 / $20.
Because two of these change on known dates, a price entry can now list `changes` with a start date, and the tool uses the price in force on the day of the run. The saved test keeps the price it actually used.
Caveats, stated plainly: the Argon and 3.8 Flash prices come from their own announcement pages, not from the main pricing table, which did not list them when read. Google gives no cached-input price for 3.8 Flash; if Google caches a repeated prompt on that model, the tool uses its fallback of one tenth of the input price. The date a price changes is compared in UTC.

**19. No Gemini plan mode (not built, on purpose).**
The owner has a Google AI Ultra plan and asked whether the test can run on it. Checked: Google's plans are used through Google's command line tool and apps, and its quota is counted in model requests per day (Google's CLI documentation lists 2,000 a day for AI Ultra), not as a percent meter. So there is no meter to read the way Claude's is, and on that plan a run that thinks hard uses the same quota as one that does not.
A one-button Gemini plan mode would have to drive Google's command line tool, whose settings for model, thinking level, tools and system prompt could not be tried here (no Google sign-in in the build environment). Building it blind would mean shipping something untested, so it is left out. The handoff package plus the new Import button covers the same need today: a Gemini agent runs the test on the plan, and the results come into the dashboard.

**20. Import button.**
Brings a handoff results file into the dashboard. The file comes from outside, so only known fields are copied, sizes are capped, each answer is graded again with this tool's answer key, and each cost is worked out again from the token counts and the prices in the file. A score or cost written in the file is ignored. It has its own switch.

**21. A hard task, behind its own switch (v1.3.0).**
Why: the first real run of all six Claude setups on the standard task (2026-11-30, 18 runs on the owner's plan) scored 30 of 30 on every setup. A test everyone aces only compares price. It cannot show where a cheaper model starts to slip.
What: a second, larger schedule made by the same generator and graded on the same 10 checks: 240 openings instead of 40, 5 fire ratings instead of 4, 12 hardware sets instead of 6, 21 groups instead of 10, and price adjustments in $5 steps so the sums have fewer round numbers. Same prompt wording. Nothing about the question changed, only how much there is to track and add.
How it is switched: a Hard task switch, off by default, in the dashboard and in `config/features.json`. Every test records which task it ran and the dashboard shows it, because results from the two tasks cannot be compared.
The standard task was not touched. Its files are byte-for-byte the same and a test now pins its fingerprint (27216164f780), so results already recorded stay valid.
The handoff package carries both tasks. The outside agent writes which one it ran in `run_info.json`; the grader picks the matching answer key, and Import does the same by the task's fingerprint.
Before building the switch, the hard task was tried once on three cheap setups to see that it can produce a miss at all. One of the three did (Sonnet 5.5 at medium, 6 of 10: one leaf count wrong, which also broke the three totals that include it).
What the full hard run showed (2026-11-30, 18 runs on the owner's plan): five of the six setups still scored 30 of 30. Sonnet 5.5 at medium scored 22 of 30 (10, 6, 6): it over-counted leaves by one in one to three groups, which also breaks the totals built on them. So the hard task does find a setup that slips, but it does not rank the other five apart on quality. Cost per passing item: Haiku 5.5 medium $0.0011, Haiku max $0.0037, Sonnet medium $0.0129, Opus medium $0.0214, Fable 5.2 high $0.0637, Opus max $0.1053. The cheapest setup was also perfect. Worth knowing when reading it: "medium" is not the same amount of thinking on every model. Haiku at medium spent about 20,000 thinking tokens on this task, Sonnet and Opus at medium about 8,000. Haiku got it right by thinking more, at a price per token low enough that it was still cheapest.

**22. First live Gemini runs, and three fixes they forced (2026-12-02).**
The owner's Google key was run on the hard task. Fixes, each with a test copied from the live reply: (1) a busy server (503 "high demand", 429) is waited out and tried up to two more times, like the Claude library does; (2) a model with no free quota on the key (429 "free_tier_requests, limit: 0") is reported as "turn on billing" and not retried; (3) Node's built-in fetch gives up at exactly 300 seconds, which cut off three high-thinking runs, so Gemini calls now use Node's https module with a 20-minute limit. Also: Gemini 4 Argon now answers 404 "no longer available to new users" and Google names Gemini 4 Carbon as its replacement; the 404 message now shows Google's own words. Carbon has no published price yet, so it is graded on score only.
Results (hard task, 3 runs each): 3.1 Flash-Lite low 6 of 30, high 7 of 30; 3.8 Flash low 7 of 30, high 26 of 30 ($0.021 per passing item); Carbon low 8 of 30, high 0 of 30 (every run thought until the model's 32,768-token output ceiling and never wrote an answer). For comparison, Claude Haiku 5.5 at medium: 30 of 30 at $0.0011 per passing item.

## Milestone checks (cost math)

Rule: before each milestone, recompute cost from raw token counts and compare with the dashboard total. More than 1% apart means stop and fix.

| Milestone | Runs | Dashboard total | Re-added from raw tokens | Difference | Result |
|---|---|---|---|---|---|
| Cost code vs hand arithmetic (Opus 5.5, 2,000 in, 1,500 out) | 1 | $0.038000 | $0.038000 | 0.00% | Pass |
| Cost code vs two real Claude Code figures (Haiku 5.5 probes) | 2 | $0.00022473, $0.00033520 | same | 0.00% | Pass |
| Full demo run, 6 setups × 3 runs | 18 | matches | matches | under 0.0001% | Pass |
| API mode against a stand-in API server | 3 | matches | matches | 0.00% | Pass |
| Real Meter mode run, Haiku 5.5 medium | 1 | $0.0028545 | $0.0028545 | 0.00% | Pass. Claude Code's own figure was also $0.0028545 |
| Handoff grader vs hand arithmetic and vs the dashboard's math check (made-up answers) | 9 | $0.207 | $0.207 | 0.00% | Pass |
| Gemini and Claude in one test, against stand-in servers for both APIs | 6 | matches | matches | 0.00% | Pass |
| Gemini cost vs hand arithmetic (1,500 in, 400 answer + 1,200 thinking out, at $4 / $20) | 1 | $0.038000 | $0.038000 | 0.00% | Pass |
| Imported handoff file, re-priced here | 9 | $0.207 | $0.207 | 0.00% | Pass |
| Real Meter mode run, all six Claude setups, standard task (2026-11-30) | 18 | $1.2071 | $1.2071 | 0.00% | Pass. Claude Code's own figures add to the same total |
| Real Meter mode run, all six Claude setups, hard task (2026-11-30) | 18 | $6.1408 | $6.1408 | 0.00% | Pass. Claude Code's own figures add to the same total |

The math reconciled on the first try at every milestone, so no fix and no step-up to xhigh was needed.

## What was tested, and what was not

Tested:
- 34 automated checks pass (`npm test`).
- One real run through Claude Code: Haiku 5.5 at medium, scored 10 of 10, cost matched Claude Code's figure to the cent.
- The meter guard, live.
- The full six-setup Claude matrix on real models, in Meter mode on the owner's plan, standard task (2026-11-30, 18 runs). Every setup scored 30 of 30. Cost per passing item ran from $0.00024 (Haiku 5.5 at medium) to $0.0170 (Opus 5.5 at max), a 72 times spread for the same score. The plan meter read 3% before and after.
- The same six setups on the hard task (2026-11-30, 18 runs): 172 of 180 checks passed. Sonnet 5.5 at medium was the only setup that missed (22 of 30). $6.14 at list prices; the plan meter went from 3% to 4%.
- API mode's request shape, token reading, cost, and the effort-rejected path, against a stand-in server that speaks the Claude API's streaming format.

- The handoff package, run from outside the repo with made-up answers: graded, priced, and opened in the dashboard.
- Gemini API mode against a stand-in server built from Google's documented request and reply: a normal run, a thinking level the model rejects, a cached prompt, a cut-off answer, a declined answer, an unknown model, a bad key, and no connection.
- The dashboard in a real browser: both key boxes, Gemini levels on Gemini rows, the start checks, and Import with a good file and a bad file.
- The Hard task switch in a real browser: flipping it changes the task named under the setup list, and a practice test run after it is labelled as the hard task.

Not tested:
- A full Gemini run against the live Gemini API. No Google key was available in the build environment. The live API was reached without a key on 2026-11-30 to see its real error replies: a bad key comes back as HTTP 400 with the reason code API_KEY_INVALID (not 401 or 403), so the tool now reads that code, reports a rejected key in plain words, and does not retry.
- The handoff package in a real Gemini harness. No Gemini model was called in the build.
- API mode against the live Claude API. No API key was available in the build environment. The first real API run happens when the owner pastes a key.
- Windows. Built and checked on Linux. `Start.cmd` and the Windows path for launching Claude Code are written but not run.

# Handoff: run the model stress test in your own harness

You are being asked to run a fixed test against the models you can reach, record what each run cost, and grade the answers. This folder has everything you need. Nothing here needs the internet or an install, apart from Node.js 18 or newer for the grader.

The test comes from [Model Stress Test](https://github.com/westidwell/model-stress-test), a free tool that answers one question: which model and thinking setting gets the most correct work per dollar. The same task has been run on other models. Your results will be put next to those, so the runs have to be made the same way. That is what the rules below are for.

## What is in this folder

| File | What it is |
|---|---|
| `TASK_PROMPT.md` | The standard test (40 rows). The whole file is the message to send. |
| `TASK_PROMPT_HARD.md` | The hard test (240 rows). Same question, six times the data. |
| `runs.csv` | You fill this in: one row per run. |
| `prices.json` | You fill this in: the price of each model you ran. |
| `run_info.json` | You fill this in: how the calls were made. |
| `answers/` | You save each model answer here, one file per run. |
| `grade.js` | The grader. Run it at the end. |
| `grader/` | The answer key and scoring code. Used by `grade.js` only. |

All data in the task is made up. There is no real project or company data in it.

## Before you start

1. Check the grader runs on your machine:

   ```
   node grade.js --selftest
   ```

   It should print `Self-test passed`. If Node.js is not available, skip grading: do the runs, fill in the files, and hand the folder back ungraded.

2. Pick the task. Use the one the person named. If they named none, use the hard one (`TASK_PROMPT_HARD.md`): current models mostly score perfect on the standard one, so it does not tell them apart. Write your choice in `run_info.json` as `"task": "standard"` or `"task": "hard"`. Use one task for every run. Do not mix the two.

3. Decide the setups. A setup is one model plus one thinking setting. Unless the person who gave you this named them, use the cheapest, the middle, and the most capable current model you can reach, each at its lowest and its highest thinking setting. Do three runs of every setup. One run is too noisy to trust.

4. Tell the person how many model calls that is (setups times three) and whether they cost money or plan quota. Get a yes before you spend either.

## The rules for a run

One run is one fresh model call. These rules keep every model on equal footing.

1. **Send exactly the contents of the task file (`TASK_PROMPT.md` or `TASK_PROMPT_HARD.md`) as a single user message.** Do not reword it, shorten it, add to it, or split it.
2. **Nothing else in the context.** No system prompt, no earlier turns, no files, no memory. If your harness adds a system prompt you cannot remove, say so in `run_info.json`.
3. **No tools.** Turn off code execution, search, and any other tool for the model being tested. The test measures what the model works out by itself. A model that runs code to add the numbers is taking a different test.
4. **Default sampling.** Leave temperature and similar settings at the model's defaults. Set the output limit high enough that the answer is not cut off (the other runs used 64,000 tokens, or the model's maximum if lower).
5. **The model being tested answers, not you.** Do not answer the task yourself, and do not fix, trim, or reformat an answer. Save it exactly as it came back.
6. **Keep `grader/` out of every model call.** It holds the answer key.
7. **Every run counts.** If a call fails, is refused, or is cut off, record that row with its status. Do not quietly retry until it works. If a different model answered than the one you asked for (a fallback), record the model that really answered.

## What to record

Save each answer as a file in `answers/`, with any name you like, for example `answers/model-a_low_1.md`. Then add one row to `runs.csv` for the run:

| Column | What goes in it |
|---|---|
| `model` | The exact model id you called. |
| `setting` | The thinking setting you used, written the way your API names it, for example `thinking_level=low` or `thinking_budget=8192`. Write `default` if you did not set one or cannot. |
| `run` | 1, 2, or 3. |
| `answer_file` | Path to the saved answer, for example `answers/model-a_low_1.md`. |
| `status` | `ok`, `error` (the call failed), `refused` (the model declined), or `truncated` (cut off at the output limit). Empty means ok. |
| `input_tokens` | Prompt tokens, as reported by the API for this call. |
| `output_tokens` | Output tokens, as reported by the API for this call. |
| `thinking_tokens` | Thinking (reasoning) tokens, if the API reports them. |
| `output_includes_thinking` | `yes` if the `output_tokens` number you wrote already contains the thinking tokens, `no` if thinking is reported separately and must be added. Check your API's usage documentation. Required when `thinking_tokens` is filled in. |
| `duration_seconds` | How long the call took. Optional. |
| `meter_before_pct`, `meter_after_pct` | Only if the calls run on a subscription plan and your harness can read how much of the plan's quota is used: the percent before and after the run. Leave empty otherwise. |
| `note` | Anything worth knowing about this run. |

Token counts must come from the API's own usage report for that call. Do not estimate them. If your harness cannot report tokens, leave those columns empty: the run is still graded, it just has no cost.

Example rows (made-up numbers):

```
model,setting,run,answer_file,status,input_tokens,output_tokens,thinking_tokens,output_includes_thinking,duration_seconds,meter_before_pct,meter_after_pct,note
model-a,thinking_level=low,1,answers/model-a_low_1.md,ok,1480,410,900,no,6.2,,,
model-a,thinking_level=low,2,answers/model-a_low_2.md,ok,1480,395,850,no,5.9,,,
model-a,thinking_level=low,3,,error,,,,,,,,"HTTP 503 from the API"
```

Then fill in two small files:

- **`prices.json`**: one entry per model you ran, copied from the vendor's official pricing page, with the address of that page in `source` and the day you checked in `pulled_on`. Use the standard price, not a batch or cached price. Do not guess a price. A model with no price is graded on score only.
- **`run_info.json`**: which task you sent (`standard` or `hard`), what harness made the calls (API, CLI, or app, and which version), who ran it, the date, and anything that differs from the rules above.

## Grade

```
node grade.js
```

The grader scores every answer on ten pass/fail checks (the four tables, their groups, counts, leaf totals, cost totals, and the grand totals). It forgives formatting and does not forgive wrong numbers. It then works out:

```
cost per run          = (input tokens x input price + billed output tokens x output price) / 1,000,000
cost per passing item = total cost of a setup's runs / total checks those runs passed
```

Thinking tokens are billed as output, which is why the grader needs to know whether your output count already includes them.

If something in your files does not add up, the grader stops and says which row to fix.

## Hand back

Give the whole folder back. The grader writes three files into `results/`:

- `summary.md`: the table to read, best value first.
- `results.csv`: one row per run, with every check.
- a `.json` file: the same results in the format the Model Stress Test dashboard takes in with its Import results button.

In your report, lead with the best-value setup and say plainly if any rule above could not be followed.

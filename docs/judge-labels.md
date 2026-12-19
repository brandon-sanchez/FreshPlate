# Meal judge agreement

The feed keeps a recipe only when the meal judge (`assess_meal` in `backend/app/ai/agents/meal_quality.py`, prompt `assess_meals`) says it is the dish the cook asked for, in a realistic portion, with a sensible method. This page covers the labeled set that checks the judge against a person, how to label it, and how to measure agreement for any judge model.

A faster judge model is worth trying only if it agrees with a person about as often as the one in production. The labels are the yardstick for both.

## The set

`backend/app/ai/eval/judge_set.json` holds 113 cases:

| Source | Cases | What they are |
| --- | --- | --- |
| `feed` | 100 | Recipes the app served between August and December 2026, read from `recipe_feed_items` with their session's preferences and kitchen. Picked across 79 feed sessions, one per session per round, so no single session dominates. |
| `fixture` | 13 | The hand-written borderline cases in `meal_fixtures.json`: side dishes, a garnish plate, snack and dessert requests, and named dishes. |

Every feed recipe already passed the judge that ran when it was served, so most should pass. The fixtures add cases that should fail, and they are the only snack and dessert requests in the set. When the agreement report shows few label failures, its TNR rests on few cases. Read it with that count beside it.

The set holds no user, household, session, or food ids. Each kitchen food a recipe uses is relabeled `f1`, `f2` and so on, and foods it doesn't use are left out. Rebuild the set with `scripts/collect_judge_set.py`. It reads Supabase with GET requests only and makes no model calls:

```bash
cd backend
venv/bin/python -m scripts.collect_judge_set --size 100 --seed 219
```

The same rows, size and seed give the same cases. Rebuilding after the feed has grown changes the set, and a case id can then point at a different recipe. The collector refuses to overwrite a set that has a labels file unless you pass `--force`. Each label records a fingerprint of the recipe it judged (`recipe_hash`), so after a rebuild the agreement script skips labels whose recipe changed, and the labeling tool asks about those cases again.

## Label the set

Labels go in `backend/app/ai/eval/judge_labels.jsonl`, one JSON object per line:

```json
{"case_id": "feed-007", "recipe_hash": "3b9f0c21a4d7", "is_requested_dish": true, "realistic_portions": false, "coherent_method": true, "note": "120 g pasta for four"}
```

The labeling tool fills in `recipe_hash`. It shows one case at a time and appends each answer as it is given, so you can stop and resume:

```bash
cd backend
venv/bin/python -m scripts.label_judge_set
```

Answer `y` or `n` to each question. `s` skips the case and `q` quits. After the three answers, type a short note for a close call, or press Enter. To change a label, run the tool with `--case feed-007`. The later line replaces the earlier one.

Expect about 30 to 45 seconds per case, so a little over an hour for all 113. Sessions of 30 to 40 cases keep the answers consistent.

### The three questions

The tool asks about the kind of dish the cook requested: a meal unless the request says snack or dessert. The first line of each case shows it.

**1. Would most people eat this on its own as the requested dish?** (`is_requested_dish`)

- Yes for a meal with a main component, either a protein such as meat, fish, eggs, tofu, beans or cheese, or a substantial dish such as pasta, a stew, a soup with body, or a grain or rice bowl. Any cuisine or format counts.
- No for a side dish, a garnish plate, two vegetables that aren't built into a dish, a plain or lightly flavored grain with a few vegetables, or one ingredient plus seasoning.
- When a meal was requested, no for a snack, a snack plate or a dessert.
- When a snack was requested, yes for a small dish most people would call a snack, such as celery with peanut butter. When a dessert was requested, yes for a sweet dish most people would call a dessert. Plain fruit or a bare condiment is neither.
- Free text that names a particular dish, such as "chickpea curry", changes the question: yes only if the recipe is that dish or a close version. Free text that names an occasion or a mood, such as "Dinner for two" or "Give me something cold", doesn't name a dish, so answer the meal question.

**2. Is the food per serving a realistic portion of that dish?** (`realistic_portions`)

The tool prints each ingredient's amount per serving in brackets. As a guide for one meal serving: 120 to 200 g of meat or fish, 75 to 125 g of dry pasta, 60 to 100 g of dry rice, two or three eggs. A meal that is clearly too small or several times too large is a no. Judge a snack or a dessert against its own size.

**3. Do the steps make sense as a way to cook it?** (`coherent_method`)

Yes when the steps are in a workable order, cook what needs cooking, and use the ingredients listed. No when a step is missing, raw meat is never cooked, the order can't work, or a time or heat is far off. Ignore wording and style.

### What not to judge

Leave out what code already checks or what the judge doesn't decide: whether each food is in the kitchen, the amount in stock, the cook's time, mood, cuisine or diet answers, and taste. Label what you see in the recipe, not what you expect the judge to say. When unsure, choose the answer most home cooks would give, and write a note.

## Measure agreement

`scripts/judge_agreement.py` runs the judge on every labeled case, one call per case through `assess_meal`, so the judge sees the same payload the feed sends it. The code portion check doesn't run, so each answer comes from the judge. A failed call isn't retried; it is counted as a judge failure.

The judge's answers are read the way the feed reads them. When the cook named a dish and the judge says the recipe is that dish, the dish answer is yes even if the judge's meal answer is no, because the feed keeps a named side dish or salad. When the judge names a food outside the kitchen, the feed would reject the recipe, but the labels don't cover the kitchen, so the report lists those cases apart and scores the three answers as given.

```bash
cd backend
venv/bin/python -m scripts.judge_agreement            # dry run: free, all-yes answers
```

The dry run checks the wiring. Add `--live` to call Gemini, which is billed. Other options:

| Option | Effect |
| --- | --- |
| `--model NAME` | The judge model. The default is the production model, `gemini-3.6-flash`. |
| `--thinking LEVEL` | Overrides the prompt's thinking level (`minimal` in `assess_meals`). |
| `--all` | Also judges unlabeled cases. |
| `--limit N` | Judges at most N cases. |
| `--concurrency N` | Calls in flight at once. The default is 4. |
| `--price-in`, `--price-out` | USD per million tokens, for a model or a date the built-in table doesn't cover. |
| `--answers-out PATH` | Writes each judge answer, with its reasoning, as JSON Lines as it arrives, so a run that stops early keeps what it paid for. |
| `--json` | Prints the report as JSON. |

### Read the report

One row per checklist answer, plus `overall`, which passes only when all three pass. "Pass" means yes.

| Column | Meaning |
| --- | --- |
| N | Labeled cases the judge answered. |
| Agree | The share where the judge and the label match. |
| TPR | Of the cases the label passes, the share the judge passes too. A low TPR throws away good recipes and costs retries. |
| TNR | Of the cases the label fails, the share the judge fails too. A low TNR lets bad recipes reach the cook. A dash means no labeled case fails. |
| Kappa | Cohen's kappa: agreement corrected for chance. It matters when nearly every label is a pass, because a judge that always says yes then has high agreement and a kappa near 0. |

The report then gives the judge's p50, p95 and slowest call time, the tokens Gemini reported, the cost at the model's rate, the case ids behind each disagreement, and the cases rejected for foods outside the kitchen.

## The two paid runs

Trying a faster judge takes two live runs on the labeled set: the production model, then the candidate. Each needs approval before it starts. Both make one call per labeled case, so 113 calls each when every case is labeled, 226 in all.

```bash
cd backend
venv/bin/python -m scripts.judge_agreement --live \
    --answers-out ../notes/judge-answers-flash.jsonl
venv/bin/python -m scripts.judge_agreement --live \
    --model gemini-3.5-flash-lite --thinking minimal \
    --answers-out ../notes/judge-answers-flash-lite.jsonl
```

Estimated cost, from the set's measured prompt size (about 236,000 input tokens for 113 cases, a median of about 2,000 per call) and 300 to 500 output and thinking tokens per call:

| Run | Model | Calls | Input | Output | Estimated cost |
| --- | --- | --- | --- | --- | --- |
| 1 | `gemini-3.6-flash`, thinking `minimal` | 113 | $0.75 per 1M | $3.75 per 1M | $0.30 to $0.39 |
| 2 | `gemini-3.5-flash-lite`, thinking `minimal` | 113 | $0.30 per 1M | $2.50 per 1M | $0.16 to $0.21 |
| | | 226 | | | $0.46 to $0.60 |

Flash rates double on 2027-01-01, which makes run 1 about $0.60 to $0.78. Pass the new rates with `--price-in 1.50 --price-out 7.50`. These rates come from the Gemini API pricing page as read on 2026-11-16, so check them before a run.

Switch the judge only if Flash-Lite's TPR and TNR on `overall` hold up against Flash's on the same labels, and look at its disagreements by hand before deciding.

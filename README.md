# FreshPlate

[![CI](https://github.com/brandon-sanchez/FreshPlate/actions/workflows/ci.yml/badge.svg)](https://github.com/brandon-sanchez/FreshPlate/actions/workflows/ci.yml)

FreshPlate tracks the food in your fridge, freezer, and pantry, and suggests meals you can cook with what you have. It favors food that expires soon. Every ingredient in a suggested recipe is a food in your kitchen or a basic such as salt or olive oil. When you cook, the app takes what you used out of stock.

The app is built with Expo and React Native. A FastAPI backend writes the recipes with a LangGraph pipeline on Gemini, grounded by vector search over Food.com recipes in Supabase pgvector.

<p align="center">
	<img src="docs/media/hero.gif" width="300" alt="From the Home screen, the cook opens Recipes, taps Generate from my fridge, and swipes through photographed recipe cards built from their kitchen.">
</p>

## What you can do with it

**Keep track of your kitchen.** Add a food by hand or scan its barcode, which looks the product up on Open Food Facts. Each batch has an amount, a storage location, and an expiry date, and the app suggests a shelf life from USDA guidance. Home shows what has expired and what to use soon. Profile holds your list of kitchen basics, which recipes can use without tracked stock.

<p align="center">
	<img src="docs/media/home.png" width="260" alt="Home screen with a What do you want to cook? prompt, a Use it up row showing carrots with one day left, and a Needs a look list of expired foods.">
	&nbsp;&nbsp;
	<img src="docs/media/inventory.png" width="260" alt="Inventory screen grouped by category, with each food's amount, location, and days until it expires.">
</p>

**Get recipes from what you have.** Type what you're in the mood for, or answer a few optional questions about the meal, time, mood, cuisine, diet, and occasion. The **Recipes** tab then shows a stack of photographed recipe cards, one per swipe. Tap **More like this** or **Less like this** to steer the next batch, and save the recipes you like.

<p align="center">
	<img src="docs/media/feed-more-like-this.gif" width="260" alt="The cook swipes through recipe cards and taps More like this to steer the next batch.">
</p>

**Cook and update your stock.** Tap **Done cooking** on a recipe. A checklist shows how much of each food the recipe uses and how much you'll have left. Adjust the amounts, confirm, and the app deducts them in one transaction. A food that runs out moves to **Recently used up**, where you can restore it. Afterward, you can record who ate and how many servings each person had.

<p align="center">
	<img src="docs/media/checklist.png" width="260" alt="The Cook it checklist lists each food with the amount you have, the amount after cooking, and buttons to adjust the amount used.">
	&nbsp;&nbsp;
	<img src="docs/media/cook-flow.gif" width="260" alt="The cook taps Done cooking, confirms the amounts on the checklist, and sees the lower stock in Inventory.">
</p>

## How it works

The app reads and writes ordinary data directly in Supabase, where row-level security limits each user to their own household. It calls the FastAPI backend for the work that needs secret keys: the recipe feed, the cook flow, generated photos, barcode lookup, and account deletion. The backend checks the user's Supabase JWT on every request.

```mermaid
flowchart LR
	App["Expo app"] -- "data, under RLS" --> SB[("Supabase<br/>Auth, Postgres, pgvector")]
	App -- "requests with JWT" --> API["FastAPI"]
	API --> Graph["LangGraph<br/>recipe pipeline"]
	Graph -- "vector search" --> SB
	Graph -- "generate and review" --> Gemini["Gemini"]
	API -- "cook RPC, feed sessions" --> SB
	API -- "recipe and food photos" --> OpenAI["OpenAI Images"]
	API -- "barcode lookup" --> OFF["Open Food Facts"]
	Graph -.-> LS["LangSmith traces"]
```

## The recipe pipeline

A recipe generator that invents ingredients is worse than none, because the cook finds out at the stove. The pipeline is built so that every recipe it returns is one this kitchen can make. It is also built so that a slow or failing model call never leaves the cook waiting with nothing to show.

```mermaid
flowchart LR
	A["analyze_inventory<br/>code only"] --> R["retrieve_recipes<br/>pgvector search"]
	R --> W
	subgraph W["write_recipes: one slot per recipe, in parallel"]
		G["generate<br/>Gemini"] --> C["code checks<br/>stock and portions"]
		C -- "pass" --> J["meal judge<br/>Gemini"]
		C -- "reject" --> F{"time for<br/>one retry?"}
		J -- "reject" --> F
		F -- "yes, with the reason" --> G
	end
```

- **Grounding.** `analyze_inventory` turns the kitchen into one line per food, with its stock and the units it can be measured in. It puts food that expires within five days first. `retrieve_recipes` embeds the kitchen with `gemini-embedding-001` and searches an HNSW index over 10,000 Food.com recipes in pgvector. The prompt treats the retrieved recipes as inspiration from real dishes, not as templates.
- **Structured output.** Gemini answers in JSON that must match a schema built for this kitchen, so an ingredient's unit must be one that the kitchen's foods use. The prompt names foods by short labels such as `f1`, which code maps back to database IDs. Short labels keep the output short, and output length sets a call's time.
- **One call per recipe.** `write_recipes` asks for each recipe in its own call and sends the calls all at once. Separate calls finish much sooner than one call for the whole batch. Each call gets its own lead food and dish format, so the batch doesn't repeat one dish.
- **Per-recipe judging, cheapest check first.** Code rejects a recipe that uses food you don't have, uses more than you have, or is too small to be a meal, unless the cook named a smaller dish such as a salad. Only a recipe that passes goes to a Gemini judge, which decides what code can't, such as whether rice and ketchup is a meal. When every recipe in a session's first batch is rejected and enough time remains, each one is written again once, with the reason attached. Later batches skip the rewrite to keep the wait short.
- **Retries inside a total deadline.** One deadline covers the whole request. A Gemini call that hits a rate limit, a server error, or a timeout gets up to three attempts inside that deadline. No call starts with less than 10 seconds left, the shortest deadline Gemini accepts.
- **Graceful failure.** A failed call costs only its own recipe. When a call failed and no recipe survived, the API answers `AI_UNAVAILABLE`, and the app keeps the cook's answers and offers to try again. An empty feed therefore always means that every call answered, and either the model found no dish or the checks rejected every recipe. It never hides an outage.

The server stores each feed session's recipes and generates the next batch while the cook reads the current one. The first request embeds the kitchen and searches pgvector once for the whole session. Later batches reuse those retrieved recipes and run only `write_recipes`.

The recipe eval runs the same pipeline over 24 fixed kitchens. Code scorers check that every ingredient is grounded and within stock, and an LLM judge checks each recipe against the preferences the cook stated. CI runs the eval's tests offline, with fixture answers in place of Gemini. [Recipe evals](docs/evals.md) describes the method and the rubric.

## Design decisions

| Decision | Why |
| --- | --- |
| The app writes inventory straight to Supabase, under row-level security | Simple reads and writes don't need a trip through the backend. The backend handles only the work that needs secret keys. |
| Stock changes go through Postgres functions that lock each food | Two phones that change the same foods wait for each other instead of corrupting stock. |
| A cook confirmation is one transaction with an operation ID | A request retried after a lost response deducts nothing twice. |
| Code checks run before the model judge | Code checks are free and exact. The judge sees only recipes that already fit the kitchen. |
| One deadline covers the whole request, with retries inside it | The app's timeout is fixed, so every retry has to fit in the time left. |
| Gemini is the only text model provider | One provider keeps the retry and deadline logic in one place. Tests and offline evals use a fake provider. |

## Tech stack

| Layer | Tools |
| --- | --- |
| Mobile | Expo SDK 58, React Native 0.88, Expo Router, TanStack Query, Zustand, TypeScript |
| Backend | Python 3.11, FastAPI, Pydantic, LangGraph |
| AI | Gemini `gemini-3.6-flash` for generation and judging, `gemini-embedding-001` for embeddings, OpenAI `gpt-image-2` for photos |
| Data | Supabase Auth, Postgres with row-level security, pgvector with an HNSW index |
| Observability and evals | LangSmith traces and experiments |
| CI | GitHub Actions: Ruff, pytest, ESLint, TypeScript, Jest, a Docker build, and CDK tests |
| Deploy | AWS Lambda behind a Function URL, Amazon ECR, SSM Parameter Store, and AWS CDK in Python, deployed from GitHub Actions through OIDC |

## Repository layout

| Path | Contents |
| --- | --- |
| `mobile/` | The Expo app |
| `backend/app/` | The FastAPI service, with the AI pipeline in `backend/app/ai/` |
| `backend/scripts/` | The recipe corpus loader, the food facts importers, and the eval runner |
| `infra/` | The AWS CDK app that hosts the API on Lambda |
| `supabase/migrations/` | The database schema, row-level security policies, and functions |
| `docs/` | Architecture, CI, deployment, and eval documentation, and the README media |

## Run it locally

You need Python 3.11, Node 22, the Supabase CLI, a Supabase project, and a Gemini API key. The iOS simulator needs a Mac with Xcode.

1. Set up and start the API as [`backend/README.md`](backend/README.md) describes. That guide also applies the database migrations and loads the recipe corpus.
2. From `mobile/`, install the dependencies and create the environment file:

	```sh
	npm ci
	cp .env.example .env
	```

3. In `mobile/.env`, set your Supabase URL and publishable key. Set `EXPO_PUBLIC_API_URL` to the address of the API.
4. Set up Google sign-in with the web steps in [Supabase's Google guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google). You create a web OAuth client in Google Cloud and give it the callback URL from Supabase's Google provider page. Then you save the client ID and secret on that same page.
5. On Supabase's URL Configuration page, add `exp://127.0.0.1:8081/--/auth/callback` to the redirect URLs. Google sign-in uses it to return to the app.
6. Start the app in the iOS simulator. The `--localhost` flag makes Expo use the address from step 5:

	```sh
	npm run ios -- --localhost
	```

To use the recipe feed, sign in and add a few foods to your inventory.

## Run the tests

From `backend/`:

```sh
venv/bin/ruff check .
venv/bin/pytest
```

From `mobile/`:

```sh
npm run lint
npx tsc --noEmit
npm test
```

CI runs these checks on every pull request, plus a Docker build of the API and the CDK tests.

## Documentation

- [Architecture](docs/architecture.md) explains each part in depth, with diagrams of the pipeline, the recipe feed, the cook flow, and auth.
- [Recipe evals](docs/evals.md) describes what the eval measures, the rubric, and how to run it.
- [How CI checks every change](docs/ci-cd.md) lists the CI jobs and the Dependabot setup.
- [Deploy the API to AWS Lambda](docs/deployment.md) covers the one-time AWS setup and how each deploy works.

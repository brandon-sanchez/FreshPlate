# How CI checks every change

GitHub Actions runs the `CI` workflow (`.github/workflows/ci.yml`) on every pull request and on every commit that reaches `main`. A PR is ready to merge when all four of its jobs pass. This page explains what each job checks, when the workflow runs, and how dependency updates arrive. After CI passes on `main`, the `Deploy` workflow deploys the API. [Deploy the API to AWS Lambda](deployment.md) describes it.

## Four jobs check the backend, the app, the image, and the infrastructure

The jobs run in parallel, each on its own GitHub-hosted machine.

| Job | Checks | Fails on |
| --- | --- | --- |
| `Backend` | `ruff check .` and `pytest` in `backend/`, on Python 3.11 | A Ruff error or a failing test |
| `Mobile` | `npm run lint`, `npx tsc --noEmit`, and Jest in `mobile/`, on Node 22 | Any ESLint error or warning, a type error, or a failing test |
| `Docker build` | Builds `backend/Dockerfile` for arm64, pushes nothing, and calls `/health` on a container started from it | An image that does not build or serve `/health` |
| `Infrastructure` | `ruff check .` and `pytest` in `infra/`, including a synth with the cdk-nag AWS Solutions checks | A Ruff error, a failing stack test, or a cdk-nag finding nobody acknowledged |

`npm run lint` runs ESLint with `eslint-config-expo` over all of `mobile/`. It allows zero warnings, so a stale hook dependency fails the build the same way a syntax error does.

The `Docker build` job exists because the production image can break while every test passes. A missing system package or a bad `COPY` path is invisible to `pytest`. The job builds the same Dockerfile that production uses, on the same arm64 architecture as the Lambda function, so the PR fails instead of the release. It caches image layers in GitHub Actions, so an unchanged dependency layer is not rebuilt.

## Lint checks the documentation and private-member rules

The documentation and visibility rules in the repository's agent instructions are lint rules, so a PR that breaks one fails CI.

In `backend/`, Ruff runs the `D` (pydocstyle) rules with the Google convention, and `SLF001`. The settings live in `backend/pyproject.toml`.

- `D100` to `D104` fail on a public module, package, class, method or function that has no docstring. A name that starts with `_` is private and needs none. `D105` (magic methods) and `D107` (`__init__`) are off, because the class docstring documents construction.
- `D417` fails when a docstring has an `Args:` section that leaves out a parameter. Either list every parameter or drop the section.
- The other `D` rules check the docstring format, such as the blank line after the summary line (`D205`).
- `D` is off for `tests/`. Test functions need no docstring.
- `SLF001` fails when code reads a `_private` attribute of another module or object with dot syntax, in tests too. It can't see a name passed as a string, such as `monkeypatch.setattr(module, "_name", ...)`, but that call still reaches a private name, so the same rule applies. Test through the public API. If a test needs a hook, such as clearing a cache, make it a documented public function. Add `# noqa: SLF001` with a one-line reason only when no public alternative can exist.

To fix a failure, run `ruff check .` in `backend/`, then write the missing docstring or move the access to a public name. Ruff can't write docstrings, so `--fix` does not help with `D10x`.

In `mobile/`, ESLint runs `eslint-plugin-jsdoc` over every `.ts` and `.tsx` file except tests. The settings live in `mobile/eslint.config.js`. The rules report warnings, and `npm run lint` allows none, so each one fails CI.

- `jsdoc/require-jsdoc` fails on an exported function, component, hook, class, constant, type, interface or enum with no `/** */` comment. Code that is not exported needs none.
- `jsdoc/no-types` fails on a type in braces, such as `@param {string} name`. The TypeScript signature already carries the type.
- `jsdoc/require-hyphen-before-param-description` fails on `@param name description`. Write `@param name - description`.
- `jsdoc/check-param-names` fails when a `@param` names a parameter the function does not have, or documents `options.enabled` without first documenting `options`. Leaving a parameter out is fine.
- `jsdoc/informative-docs` fails on a comment that only repeats the name it describes, such as "The card." on a `card` prop.

`@param` and `@returns` are optional. Add them only when they say something the signature can't.

To fix a failure, run `npm run lint` in `mobile/`, then add or correct the comment that the warning points to.

In the database, `backend/tests/test_database_comments_postgres.py` applies every migration to a throwaway database. It fails when a `public` table or view, or a `public` function that `authenticated` can execute, has no `COMMENT ON`. Like the other `*_postgres.py` tests, it runs only when `FRESHPLATE_TEST_POSTGRES_DSN` points at a local PostgreSQL server with `pgvector`, so the `Backend` job skips it. Run it before you push a migration:

```bash
(cd backend && FRESHPLATE_TEST_POSTGRES_DSN=postgresql://localhost/postgres pytest tests/test_database_comments_postgres.py)
```

To fix a failure, add `COMMENT ON TABLE`, `COMMENT ON VIEW` or `COMMENT ON FUNCTION` to the migration that creates the object. If that migration has already shipped, add the comment in a new migration.

## Each commit runs CI once

The workflow listens for two events:

- `pull_request` fires when you open a PR or push to its branch.
- `push` fires only for `main`, when a PR merges or someone pushes there directly.

If `push` fired for every branch, each commit on a PR branch would start two identical runs, one for each event. Limiting `push` to `main` prevents the duplicate.

A branch with no open PR gets no CI. To get CI on unfinished work, open a draft PR.

## A newer push cancels the older run

If you push to a PR while its last run is still going, GitHub cancels that run and starts a new one. The cancelled run was testing a commit the PR no longer points at, so its result has no use.

Runs on `main` are never cancelled. Each one gets its own concurrency group, keyed by its run ID, so a later merge cannot replace it. Every commit on `main` gets a complete result.

## Dependabot sends weekly grouped updates

Dependabot (`.github/dependabot.yml`) checks Python (`backend/` and `infra/`), npm (`mobile/`), and GitHub Actions once a week. Each configured directory gets at most two grouped PRs a week: one with all its minor and patch updates, and one with all its major updates. Majors are the updates that need code changes, so they stay apart, and a broken major never blocks the safe ones.

Some npm packages must match the Expo SDK version exactly: `expo`, `expo-*`, `react`, `react-native`, `jest`, `eslint`, `typescript`, and a few more listed in the config. Dependabot never updates them, because even a patch release outside the SDK's set can break the app. To update them, run `npx expo install --fix` in `mobile/`, or upgrade the SDK. The last section shows how.

A green Dependabot PR proves that the code still lints, type-checks, and passes its tests. It does not prove that the app runs on a phone, because Jest replaces native modules with mocks. Before you merge an update to a native package, run the app.

The `dependabot-auto-merge.yml` workflow turns on auto-merge for patch and minor PRs, so they merge once all four CI checks pass. Major PRs, and PRs whose update type is unknown, stay open for a person to review. The Expo-pinned packages above never get Dependabot PRs, so they never merge without someone running the app. To stop a pending auto-merge, open the PR and click **Disable auto-merge**.

## Branch protection on `main`

Every change must reach `main` through a PR, and the `Backend`, `Mobile`, `Docker build`, and `Infrastructure` checks must pass first. Force pushes to `main` and deleting it are blocked. The rule applies to admins too. To see the current rules, open **Settings** > **Branches** on GitHub.

## Claude's footer is removed from GitHub text

Claude Code cloud sessions reach GitHub through a proxy that adds a "Generated by Claude Code" line to the text they post. The `Remove AI footers` workflow (`.github/workflows/remove-ai-footers.yml`) takes the line out of issues, pull request descriptions, comments and reviews when they are posted or edited. The line stays visible until the job finishes, and GitHub keeps it in the text's edit history. Notification emails may still show it.

## Run the checks before you push

To catch failures before CI does, run the same commands from the repository root. Each command runs in a subshell, so your shell stays in the root.

1. Check the backend:

	```bash
	(cd backend && ruff check . && pytest)
	```

2. Check the app:

	```bash
	(cd mobile && npm run lint && npx tsc --noEmit && npm test)
	```

3. Check the infrastructure:

	```bash
	(cd infra && ruff check . && pytest)
	```

4. Build the image:

	```bash
	docker build backend
	```

When you open the PR, fill in every section of the template. Under **How it was tested**, list the commands you ran and what you saw.

## Upgrade the Expo SDK by hand

To move `mobile/` to the latest Expo SDK, run:

```bash
cd mobile && npx expo install expo@latest && npx expo install --fix
```

The second command moves every SDK-matched package to the version that the new SDK expects. Then run the checks above and the app itself.

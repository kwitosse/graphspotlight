# Can a coding assistant build with GraphSpotlight?

There are two evals. The first one tests the [skill](../../skills/graphspotlight/SKILL.md)
with the published npm packages. The second one, below, tests a checkout.

## The skill

Four small apps: a service map, live data with a dark mode, a network of 240 machines in
plain TypeScript, and an org chart. `skill/tasks.mjs` holds the prompts and data.

```sh
node scripts/agent-eval/skill/prepare.mjs ../skill-runs 3
# Now let an assistant do TASK.md in each folder, with a fresh start per folder.
node scripts/agent-eval/skill/grade.mjs ../skill-runs
```

`grade.mjs` builds each app and clicks through it in Chromium. It cannot judge the look, so
view the saved pictures as well.

Result on 2026-12-28 with Claude Sonnet and 0.1.0-alpha.8 from npm: 12 of 12 apps passed, three
per task. The first run of each task had an earlier text of the skill. The assistants
were told to read the skill, so this does not show that they find it by themselves. We did
not run the same tasks without the skill, so this does not show how much it helps.

# GraphSpotlight agent cold-start eval v1

Run from a private GraphSpotlight checkout with the project's Node and pnpm toolchain, offline package cache, and the Chromium version expected by `@playwright/test`. The eval uses only a synthetic React app and keeps the browser on an ephemeral loopback port. Use a native client already authorized for the SDK. Check its version and run a neutral prompt outside the checkout before opening the fixture.

## Reproduce a baseline

```sh
export TMPDIR="$(realpath "${TMPDIR:-/tmp}")"
pnpm install --offline --frozen-lockfile
mkdir -p dist/agent-eval-runs
node scripts/agent-eval/run.mjs "$(git rev-parse HEAD)" baseline \
  dist/agent-eval-runs "$CODEX_CLI" "$VERIFIED_MODEL"
```

`CODEX_CLI` is the path to the working native executable. Use the same executable, model, medium reasoning effort, platform and toolchain for all paired samples. Capture the base SHA and clean tree status before running. The runner packs the SDK locally and installs the six React packages into an isolated npm project. Each fixture receives its own copy of those installed files, tarballs and checksums.

The contributor starts in a disposable clone with `scratch-app/` and automatic repository instructions. The consumer starts in a fresh directory with the installed files, a copied offline quickstart and starter sources. Every task receives a fresh, ephemeral native turn. The resume task receives two fresh turns. Its second turn receives the disk handoff after the runner injects a host-height regression.

| Task                       | Independent check                                                                                                           |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| First graph                | Strict TypeScript, esbuild production bundle, three fixture nodes paint on Canvas                                           |
| Edge details and Waterpipe | Painted 72% and 0% samples, a real click, correct app-region value and public selected ID                                   |
| Diagnose blank graph       | Observed invalid target failure, precise diagnosis, fixed graph and working browser                                         |
| Resume from handoff        | Recorded revision and prior check, observed stale browser failure, later Payments paint with preserved selection and camera |

The app-local `npm run check` covers strict typing and a small esbuild production bundle. Browser verification is run by the grader outside the native turn. Use `pnpm consumer:first-graph:check` for the separate Vite and packed-consumer regression gate. Keep app data, APIs, prompts, model settings and scoring fixed across variants. Change one instructions surface at a time. The case selector `GRAPHSPOTLIGHT_EVAL_CASE=consumer-panel` is available for a focused investigation and yields an incomplete matrix.

## Compare one documentation change

Put the test variant in `entry.md` (replacement contributor `AGENTS.md`), `offline.md` (supplementary offline React guide), or `handoff.md` (shared resume instructions), in a local directory accessible to the runner. Set `GRAPHSPOTLIGHT_EVAL_VARIANTS` to that directory and `GRAPHSPOTLIGHT_EVAL_TEMPLATE` to the baseline template path in its manifest. Reusing the template verifies all six archive hashes before a trial and avoids rebuilding SDK code between measurements.

```sh
node scripts/agent-eval/run.mjs "$BASE_SHA" offline \
  dist/agent-eval-runs "$CODEX_CLI" "$VERIFIED_MODEL"
node scripts/agent-eval/summarize.mjs dist/agent-eval-runs offline
```

Keep `dist/`, native transcripts and disposable workspaces local. The Git-tracked results should contain only redacted observations, exact public command names, package hashes and aggregate numbers. No artifacts are published and no CI workflows are started.

## Score a run

- Success means the independent grader passed. Count native model failures, missing prerequisites and infrastructure failures separately when interpreting the data. A missing native client is untested.
- First green is elapsed time from launch to the first observed successful `npm run check`. Resume time is measured from the second turn. Timing compares pairs that both pass the independent grader and both have an observed first green.
- Report shell calls, input and cached input tokens, and actual user-clarification requests. Review question-shaped lines in the native events since code, status messages and punctuation can look like questions.
- A trial needs at least 20 percentage points higher success or 30% lower paired median first-green time with equal correctness, and no independently verified baseline success may regress. The small local sample and tool-load variability limit inferences across models.

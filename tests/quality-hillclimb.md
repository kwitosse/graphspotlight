# SDK reliability baseline

> Historical evidence. Measurements apply to the stated revision and test environment.

Production baseline `b8b21c4bed451c866905c03065f60c74bb1bfbfd`, tree `32b75f8210387c7644327011b40db9344746af24`. The worktree was clean before adding this measurement. Use Node 24.22.3, pnpm 11.7.0 and the frozen lockfile.

## Fixed acceptance criteria

| Case                           | Weight | Expected public behavior                                                                                                                           |
| ------------------------------ | -----: | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1 GEXF typed scalar           |      3 | An annotator's XML attribute above the ID budget and within the scalar budget imports, survives editing/export and reimports unchanged.            |
| Q2 foreign-document Canvas     |      3 | A direct renderer Canvas in a separate DOM window receives a wheel gesture through the public attachment API, changes zoom and consumes the event. |
| Q3 queued neighbor retry       |      2 | With one slot, superseding a queued request before its transport starts lets the replacement fetch and commit once. The original is superseded.    |
| C1 CSV invalid rows            |      3 | An invalid quoted record fails through `parseCsvGraph` without a partial graph.                                                                    |
| C2 version-1 saved view        |      3 | Restoring a JSON checkpoint reports a missing selected node and preserves newer source data and positions.                                         |
| C3 foreign-document overlay    |      2 | Wheel input on an app-owned descendant is neither consumed nor applied to the graph. Detaching restores the host style.                            |
| C4 external consumer lifecycle |      3 | Engine destruction aborts and releases an app-installed resource, prevents store callbacks and allows reuse on another engine.                     |

Count each failing case once at its fixed weight. The final weighted failure sum must be at most half the baseline sum with zero baseline-passing controls regressing. Higher weights represent unusable input, data loss or stranded app resources. Lower weights represent interrupted but recoverable input. Installation, test-runner errors and skips provide no case evidence. Require three hypotheses and an independent regression suite as well as the matrix. Stop when accepted, after two attempts without added verified benefit, or upon a demonstrated blocker that cannot be resolved reversibly.

Run the two hypothesis commands and the two held-out control commands separately. The browser tests use the built package exports and local Chromium, with an in-memory bundle and no server.

```sh
pnpm build
pnpm exec vitest run tests/quality-hillclimb.test.ts --maxWorkers=1 --minWorkers=1 -t 'Q[13]'
node --test --test-name-pattern=Q2 tests/quality-hillclimb-browser.mjs
pnpm exec vitest run tests/quality-hillclimb.test.ts --maxWorkers=1 --minWorkers=1 -t 'C[124]'
node --test --test-name-pattern=C3 tests/quality-hillclimb-browser.mjs
```

## Measured iterations

| Case | Baseline | Candidate | Evidence                                                                                                                                                                                                             |
| ---- | -------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1   | Failed   | Passed    | GEXF rejected the annotation with an attribute-budget error. The edited annotation now roundtrips with its original Unicode, XML escapes and whitespace. The ID and scalar ceilings have independent boundary tests. |
| Q2   | Failed   | Passed    | A real Chromium iframe canvas failed the outer window's constructor check. Its wheel event now changes zoom and is consumed. The target test also rejects nested canvases and SVG elements.                          |
| Q3   | Failed   | Passed    | The original synchronous retry hit capacity before transport could start. It now commits exactly once through the replacement request. Existing tests retain backpressure until a running transport settles.         |

The fixed scope is 19 possible failure points. The baseline scored **8** and the threshold was **4**. Candidate production SHA `daee4f265d9b017d7d7228e314088d5efa24eaf6` scored **0**. The retained iteration scores were 8 → 5 → 2 → 0. The independent suites passed 174 adapter/interchange tests, 67 interaction/binding/lifecycle tests and 110 Core/recovery/saved-view tests.

The first Q1 fixture omitted the required empty `edges` element. That result was discarded. The score uses the structurally complete fixture rerun against the unchanged production baseline. No behavior assertion or weight changed. The fixed plan before results were appended had SHA-256 `cd75ad280d1339a4c97620d4fb3fc33e44e1a0f5ae9d15f754d35b34a9a801da`. The scored Vitest file had SHA-256 `78a2b691cd29e289dbf62a3319e715ef306804a65e614bd17705d8afd8d5326a`. The original Chromium fixture SHA-256 was `4cf0388b4bc39d0022b981cd16020f63c244812bbcbbcd93377e237150103f33`. The final browser runner imports Node’s `URL` explicitly for lint. The scenarios and assertions are identical. All three implementation iterations reproduced an improvement.

The held-out fixtures were declared in advance. Their baseline results were sealed until the candidate production commit existed. Before and after, C1 rejected an incomplete CSV, C2 restored version 1 against changed topology, C3 preserved the app overlay and C4 released an app-owned store subscription. The fixtures were known to the author and the baseline outcomes were withheld. Baseline control log SHA-256 values were `2d1d5ed53fbc897a1beabafd21e7123b763e6640bb89a9a62b5fe2d584b69f66` (Vitest) and `5902f9bbca4cc5afb20bac1c1cfdb877ebaa14ce3f51804afb343f132b1b4fb3` (Chromium).

The initial full baseline suite passed 2,655 tests and failed 10 existing Vite tests in four files because the macOS temporary path passed through a symlink. Those four files passed all 19 tests on a targeted rerun with `export TMPDIR="$(cd "$TMPDIR" && pwd -P)"`. Use that path for the full candidate run. The underlying setup is local macOS and Chromium. The score covers these seven SDK scenarios. An external production integration and other browser engines were outside this run.

An independent temporary Node consumer installed the Core, Renderer, Interactions and GEXF tarballs with `npm install --offline --ignore-scripts --no-audit --no-fund ./packs/*.tgz`, alongside the pinned SAXE dependency as a local tarball. All four public imports resolved to real files under that consumer's own `node_modules`. The installed GEXF roundtrip and queued retry passed. An initial consumer fixture omitted the reconciliation-required edge ID and returned the documented validation error. The installed success-path verification used an explicit edge ID.

If another round is opened, test destruction of an app-owned React engine between render and subscription. Verify the selector can subsequently attach to the replacement through the public binding.

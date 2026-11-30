# Agent readiness evidence

> Historical evidence. Measurements apply to the stated revision and test environment.

Baseline source commit `b8b21c4bed451c866905c03065f60c74bb1bfbfd`. The worktree was clean at capture. [SDK issue #1](https://github.com/kwitosse/graphspotlight/issues/1) and [PR #24](https://github.com/kwitosse/graphspotlight/pull/24) already cover automatic instructions and the earlier offline starter. [SDK issue #14](https://github.com/kwitosse/graphspotlight/issues/14) calls for a repeatable adoption loop.

Trying a neutral prompt from outside the checkout confirmed `gpt-6.2-sol` in the desktop-bundled Codex CLI `0.171.0-alpha.13.2`. Standalone Codex CLI `0.142.5` received an account model-catalog error. The bundled client's local prompt inspection also showed automatic contributor instructions without a filename hint. Claude Code `2.1.81` was signed out and remains untested. See [OpenAI's model selection and availability](https://developers.openai.com/codex/models) and [Claude Code's model configuration](https://code.claude.com/docs/en/model-config).

## Matched runs

The runner used medium effort, Node `24.22.3`, pnpm `11.7.0`, macOS ARM64, and the same six npm-installed tarballs for each trial. Acceptance was at least +20 percentage points in independent pass rate or at least 30% shorter paired median time to first green without a correctness regression.

| Change                   | Independent passes | Median first green        | Shell calls | Input tokens (cached)                         |
| ------------------------ | ------------------ | ------------------------- | ----------- | --------------------------------------------- |
| Contributor entry links  | 3/3 → 3/3          | 131.1 s → 49.0 s (−62.7%) | 33 → 31     | 881,155 (822,528) → 748,692 (647,424)         |
| Offline guide v1         | 3/3 → 3/3          | 159.4 s → 55.7 s (−65.0%) | 39 → 38     | 1,198,468 (1,113,344) → 798,015 (710,144)     |
| Handoff and revalidation | 2/2 → 2/2          | 37.3 s → 19.8 s (−47.0%)  | 52 → 60     | 1,267,786 (1,107,840) → 1,172,546 (1,043,584) |

| Role        | Task                          | First green, baseline → variant | Browser verification |
| ----------- | ----------------------------- | ------------------------------- | -------------------- |
| contributor | First graph                   | 144.1 s → 54.1 s                | passed → passed      |
| contributor | Waterpipe and detail panel    | 131.1 s → 49.0 s                | passed → passed      |
| contributor | Invalid edge diagnosis        | 53.2 s → 46.1 s                 | passed → passed      |
| consumer    | First graph                   | 159.4 s → 52.9 s                | passed → passed      |
| consumer    | Waterpipe and detail panel    | 167.1 s → 55.7 s                | passed → passed      |
| consumer    | Invalid edge diagnosis        | 87.9 s → 61.8 s                 | passed → passed      |
| contributor | Stale checkpoint and Payments | 30.1 s → 18.0 s                 | passed → passed      |
| consumer    | Stale checkpoint and Payments | 44.6 s → 21.6 s                 | passed → passed      |

All three changes crossed the timing threshold with equal verified success (8/8 on each side across the isolated trials). The Handoff guide used eight more shell calls across four turns. Its measured gain concerns time to the first green after reopening, while median combined active turn time changed from 183.9 s to 175.3 s.

Native shell calls and total input tokens count both turns for resume. First green is the observed successful `npm run check` in the final turn. The browser grader independently verifies the delivered result. Context totals include cached tokens as reported by the client. The native event review found zero user-clarification requests before and after.

These are single paired observations per role and task on a shared machine. Host load and prompt caching varied. The results support this local choice of instructions and do not estimate a model-wide or cross-client effect.

## Corrections and independent checks

- Four runs in a Vite-based pilot timed out. After a nested browser-server attempt hit the native sandbox, the measured runs assigned the browser to the independent grader and used the same esbuild check for every native task. Pilot timings are excluded.
- A centered label covered the original contributor Waterpipe measurement point. The corrected checker samples along the edge. Both unchanged baseline panel builds passed the corrected check.
- A zero-height host can leave a one-pixel Canvas that paints no nodes. The first resume baseline stopped at the checker’s narrower negative-control assertion. Both resume cases were rerun under the corrected predicate and replaced only after their independent verification passed.
- The original source checkout passed `pnpm build`, `pnpm typecheck` (54 example projects), `pnpm test` (2,665 tests), `pnpm lint`, `pnpm format`, and `pnpm consumer:first-graph:check` (five packed Chromium cases). Canonicalizing `TMPDIR` resolved a macOS alias issue in the original Vite unit runs. The offline guide's exact TypeScript snippet typechecked with the installed tarballs.

The retained branch also passed build, typecheck, all 2,665 unit tests, lint, format, 37 documentation contracts, and the local VitePress build.

## Continue

Use the [eval commands](./README.md) with the base SHA above. The local `dist/agent-eval-measured/` contains paired manifests and native events. `dist/agent-eval-resume-retry/` contains the full corrected baseline resume traces. `dist/first-graph-consumer/report.json` records the independent packed browser run. Tarball hashes are recorded in each manifest.

Repeat the same fixture and scoring in counterbalanced order on a quieter host to check timing stability. The next client comparison needs a signed-in, explicitly authorized Claude Code client and a neutral model-availability check.

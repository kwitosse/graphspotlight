# Surveyed device heights: moderated comparison

Use this local pilot to compare **labeled 2D side elevation + list** with **spatial view + list** for the same physical-height task. Both use the existing demo's device details, selectable records and one floor datum. The optional trial URL locks the condition. Ordinary demo links still allow free exploration.

## Run a session

From the repository root, run `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm examples:build:spatial`, then `pnpm exec vite preview --outDir dist/examples --host 127.0.0.1`. Open the printed local address followed by `/vanilla/spatial/index.html?fixture=height&case=A&trial=elevation`. Change only `case` and `trial` for each row below. For an offline-installed package check, with Chromium installed for Playwright, run `node scripts/check-spatial-height-trial.mjs`.

Assign four participants to successive rows. Keep device, viewport and available input methods the same across each pair. Load a **fresh URL** for each attempt. Give no answer feedback between attempts. Use an anonymous session code and record the row, trial number and input method alongside each saved JSON file. Reloading clears an unsaved run.

| Row | First trial   | Second trial  |
| --- | ------------- | ------------- |
| 1   | A · elevation | B · spatial   |
| 2   | A · spatial   | B · elevation |
| 3   | B · elevation | A · spatial   |
| 4   | B · spatial   | A · elevation |

Read the same prompt in each condition: “Select the higher of the two devices with measured heights. Report how much higher it is, in metres, and enter its system ID.” Let the participant use the view or the list. **Start trial** reveals the fixture. Let them submit one answer or end without answering. Save the record locally. After both trials ask “What did you use to decide?” and “Where, if anywhere, were you unsure?” As a separate untimed probe, ask them to find the unmeasured device in the list and read its ID. For a stacked-selection probe open the ordinary fixture, choose **Top** and ask them to inspect both devices at the same point. Keep these probes separate from trial scores.

## Score and interpret

- Time runs from Start to first submission or explicit stop, including answer entry. `submitted` separates a wrong answer from an abandoned attempt. Mark a browser interruption or lost file as missing. Never give it a zero time.
- Success requires the higher device to be selected at submission, the 6 m difference, and its system ID (trimmed and case-insensitive). Keep the three component scores, even on failure.
- `nonTargetPicks` counts each change to another non-null, non-target device while the clock runs. The ordered `picks` retain the device and input origin. Looking up the lower device or cycling a stack can be a deliberate inspection. Report these visits separately from incorrect final answers. Hover, clearing and repeated selection of the same current ID do not count.
- Both cases have identical XY (12 m, 8 m), measured heights (18 m and 24 m), one missing height and the same links. Case A's higher/lower/unknown IDs are SYS-209/SYS-417/SYS-583; case B's are SYS-732/SYS-356/SYS-891. The list reverses the order of the two measured devices in B. Keep this key out of the participant's view.
- Compare within each participant. Report success counts, component errors, non-target picks, elapsed times on successful attempts, and abandonment separately for each condition. Inspect first attempts separately: the difference is the same in both cases and may be remembered. Record use of list only and comments about which view supplied which clue. Four people provide observations for the next iteration, not population-level speed claims.

| Anonymous session / row | Trial / fixture / view | Input / list or diagram | Selected / difference / ID correct | Elapsed ms / non-target picks | Stop or observed difficulty |
| ----------------------- | ---------------------- | ----------------------- | ---------------------------------- | ----------------------------- | --------------------------- |
|                         |                        |                         |                                    |                               |                             |

No human sessions have been recorded here. The browser checks establish selection and scoring mechanics only. This physical-height comparison does not assess semantic layers, path following, longer sessions or larger scenes.

# Maintainer runbook

Start after the public SDK launch. Treat GitHub Issues as the backlog. Keep the
canonical decision and current next step in the issue, using the labels already
available. The repository owner handles prioritization and releases and can
delegate triage or review as capacity allows.

| Responsibility                                       | Owner                                               |
| ---------------------------------------------------- | --------------------------------------------------- |
| Inbox, dedupe, repro and reporter follow-up          | Triage maintainer on duty                           |
| Fix, tests, docs and PR follow-through               | Assignee, with the triager tracking unassigned work |
| Acceptance and merge decision                        | A maintainer who did not author the change          |
| Release decision, verification and reporter closeout | Release maintainer, normally the repository owner   |
| Private reports and disclosure                       | Repository owner or designated security maintainer  |

## Inbox and triage

1. Review the inbox twice a week as capacity permits. Triage new reports and
   follow-up replies. Acknowledge the report, record the next action and say
   when you expect to check again. These are internal targets.
2. Move suspected security issues to the [private reporting path](../SECURITY.md).
   If sensitive material is already public, avoid quoting it. Ask the owner to
   limit exposure, coordinate rotation where appropriate and handle disclosure
   privately. Keep report details and private artifacts out of public issues and
   ordinary backlog views.
3. Search open and closed issues by symptom, package, affected version and
   user task. For a duplicate, preserve new sanitized evidence on the canonical
   issue, then link it from the duplicate and close with the `duplicate` label
   and reason. Ask the reporter to follow the canonical issue.
4. Classify and record the evidence:
   - **Regression** — reproduce with a minimal synthetic graph and exact public
     entry point, package version or source SHA, environment, and expected and
     actual result. Compare with a known good version or commit to establish
     regression. Record the failing and passing versions or state what remains
     unknown. Use the [runtime reproduction guide](../docs/support-reproduction.md)
     when helpful. Inspect any attached reproduction before running it and
     use an isolated environment with synthetic data.
   - **User need** — record the user’s task, frequency, impact, workaround and
     desired outcome. Add corroborating use cases to the canonical issue. A
     documentation gap can be the smallest sufficient fix.
   - **Idea** — feature ideas arrive in GitHub Discussions under Ideas. Open an
     issue once an idea is accepted, and link both ways. Record the hypothesis,
     the evidence that would change its priority, and when to revisit it. Keep proposals without a demonstrated
     need in the backlog for discussion.
5. Mark a missing actionable detail with `question` and ask one focused
   follow-up. If there is no reply after roughly 14 days, check once more.
   After roughly 30 days, close manually with the reason and invite the reporter
   to supply evidence for reopening. Leave confirmed regressions open while
   they await a fix. Close declined proposals with the reasoning and a reopen
   condition where appropriate.

## Labels and views

Apply one primary type where possible: `bug`, `enhancement` or
`documentation`. Add `accessibility` for an affected user path and
`question` while input is needed. Use `duplicate` for linked duplicates and
`wontfix` when the maintainer explicitly declines work. Apply `help wanted`
or `good first issue` only to scoped, actionable work with acceptance criteria
and a named maintainer contact. Existing unlabeled items can be triaged
individually as they are revisited.

Use GitHub Issues with these queries. Issue forms apply type labels at creation,
so the inbox includes new issues across all types.

| View                       | Query                                                   |
| -------------------------- | ------------------------------------------------------- |
| Inbox and reporter replies | `is:issue is:open sort:updated-desc`                    |
| Needs information          | `is:issue is:open label:question sort:updated-asc`      |
| Defects                    | `is:issue is:open label:bug -label:question`            |
| Needs and ideas            | `is:issue is:open label:enhancement -label:question`    |
| Documentation              | `is:issue is:open label:documentation -label:question`  |
| Active work                | `is:issue is:open assignee:*`                           |
| Ready for contributors     | `is:issue is:open label:"good first issue" no:assignee` |

Each week, pick up to three actionable issues and record their order in the
maintainer’s working list with links to the issue decisions. Keep assignees for
work someone has accepted. Clear stale assignments with a human check. Once a
month, revisit deferred ideas and older open work. Record why priority changed
or why the issue was closed. Leave the launch backlog and release sequence
under their existing owner and process.

## Priority and ownership

Assess impact, reach, workaround and confidence. Record the priority and its
rationale in the issue before assigning it.

| Priority | Criteria                                                                                                                           |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Data loss or a widely broken core workflow with no practical workaround. Triage immediately when seen. Handle security privately.  |
| P1       | Confirmed regression in a supported workflow, a serious accessibility barrier, or a well evidenced blocker with a poor workaround. |
| P2       | Confirmed limited defect, actionable documentation gap, or demonstrated user need with a workable alternative.                     |
| P3       | Exploratory idea or low-impact improvement awaiting evidence.                                                                      |

For ties, favor broader impact and a weaker workaround, then confidence, then
the smaller verified fix. Re-rank with new evidence. Treat user priority and
implementation effort as separate inputs.

Before starting, record an assignee, the affected contract or workflow,
observable acceptance criteria, and the planned verification. For bugs,
specify the failing behavior and evidence expected after the fix. For features,
define the minimum useful outcome, compatibility boundaries and examples.
For documentation, state the exact reader task or example to verify.

## Fix, review, release and closeout

1. Link the focused PR with `Refs #…` when a fix still needs to ship. Keep the
   issue open until the promised fix is available. Use a closing keyword only
   when merging completes the task.
2. The reviewer compares the PR with the issue’s acceptance criteria, reviews
   compatibility, checks the test and docs evidence and confirms results for the
   current head. For a source or behavior change, follow the repository gates
   and [release policy](../docs/releases.md). Ask for an independent maintainer
   review of workflow, permission or release changes before merging.
3. The release maintainer chooses the candidate and verifies the exact source
   SHA, successful gates, changeset or notes when applicable, and the relevant
   packed-consumer or browser result. Use the repository’s existing, separately
   authorized publication process. Record the shipped package version, tag or
   documentation revision and check the affected workflow in that output.
4. Thank the reporter in the canonical issue. Link the fix and the verified
   version or documentation revision, describe how to verify it, and close when
   available. If the fix is merged and waiting for release, say so and leave the
   issue open. Reopen on new evidence or a recurrence. Handle security
   acknowledgments and any coordinated disclosure through the private channel.

## Fork checks and owner rollout

Public PR validation runs on GitHub-hosted runners. Review the current SHA,
workflow and action changes, lockfiles and executable inputs before approving
an outside contributor’s run. The small **Intake templates / Template syntax**
check applies to the paths listed in its workflow. It uses a restricted
`pull_request` job and does not publish artifacts. Storybook and the existing
path-specific website checks have separate roles. Read [GitHub’s fork approval
instructions](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/approve-runs-from-forks).

Before accepting outside contributions, the owner should:

- Enable [private vulnerability reporting](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository)
  if needed. Verify the report form as a signed-in account without repository
  write access.
- In Actions settings, confirm read-only defaults, fork-run approval policy,
  allowed pinned actions and hosted runner availability. Ensure public workflows
  cannot access any self-hosted runner. Conditional YAML is not a substitute for
  runner access controls because a PR can alter its workflow definition.
- After the rollout reaches `main`, verify the issue chooser, both issue forms, the Ideas form
  and fork PR entry from an outside account without submitting a report.
  If the owner authorizes a live smoke PR, inspect its current SHA and
  confirm the chosen runner, read-only permissions, approval behavior and
  unchanged publication state. Keep path-filtered checks advisory unless the
  owner adopts a policy that handles skipped checks.
- Assign triage and release ownership and decide any branch protections or
  required review/check rules separately. The starter process works with the
  existing labels and ordinary issue searches.

See [optional automation](MAINTAINER_AUTOMATION.md) for later decisions.

# Optional maintenance automation

Revisit these options after the manual process has real traffic and measurable
bottlenecks. Bring each change through its own maintainer decision and review.

| Option                    | When to consider it                                            | First step                                                                                                              |
| ------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Triage report             | Inbox follow-up consistently slips                             | Generate a read-only list of age, status and missing evidence. Let a maintainer decide on labels and replies.           |
| Priority and status board | The weekly issue list is hard to keep current                  | Agree on minimal fields and migrate active work one issue at a time.                                                    |
| Targeted CI coverage      | Real fork PRs show missing coverage or repeated avoidable cost | Measure runtime and failure modes, then design a bounded hosted job that complements existing checks.                   |
| Release tracking          | Merged fixes regularly miss reporter closeout                  | Produce a private, read-only checklist from reviewed release metadata. Verify shipped versions before any human update. |

Keep any metadata-writing integration separate from PR code execution and scope
its token to the one approved operation. Use trusted workflow definitions;
treat issue text, PR code and artifacts as untrusted data. Never run fork code on
a self-hosted runner, check out or execute a fork with `pull_request_target`, or
feed untrusted workflow artifacts into a privileged follow-up. Keep merge,
publication, closure and external messaging decisions with maintainers.

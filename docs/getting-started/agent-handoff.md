---
search: false
---

# Resume a GraphSpotlight task

Leave `HANDOFF.md` in the working app or checkout. Record the smallest set of facts the next session needs.

```markdown
## Scope and identity

- Working directory and branch, if present
- Full source commit from git HEAD or the installed preview's revision.txt
- Artifact checksum file and relevant changed paths
- Last accepted behavior and the single next action

## Evidence at the checkpoint

- Exact commands and their working directory
- Exit status and the observed UI action, selected ID or diagnostic
- A checksum of the files that control the result, such as the graph fixture,
  styles and entry file, and the location of the verification output
- Unchecked items and any blocker
```

At resume, compare the current revision and changed paths with the note. For an installed app, compare the artifact revision and hashes. Re-run the narrow command **and** the user action that previously passed. A clean build alone can miss a zero-height graph, stale input or an incorrect selection. Capture the failed observation before fixing drift and re-run the same check afterward. Use the current state to continue the next action, then update the note with what actually passed.

---
'@graphspotlight/analytics': minor
---

Add `analyzeCriticalPath` to calculate activity schedules, slack, and all tied
critical dependencies over a directed acyclic snapshot.
Critical IDs trace the forward-pass finish, even when a shorter path rounds to
zero displayed slack.

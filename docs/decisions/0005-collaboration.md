---
search: false
---

# 0005 Shared investigation and collaboration

> Decision record. For current behavior, check the linked guides and public API.

**Status** — Deferred. Start with presence after an application provides a
shared investigation workflow, room authorization and a transport.

A shared investigation could let two operators see which services the other is
examining and choose to follow a camera. Each operator needs a private view by
default. The existing saved-view and editing facilities cover a local graph,
selection, layout positions, annotations and history. They supply no shared
membership, authorization or ordering. The current repository has no host with
an authenticated room and a representative reconnect and revocation workflow.
A two-tab `BroadcastChannel` demo could prove local plumbing under one origin.
It would leave those collaboration contracts untested.

## Presence before shared mutation

- The app would authorize a room with a specific source scope and a short-lived
  session. An optional binding would use an injected transport. Sessions would
  negotiate a protocol version. A room ID would locate a room and confer no
  access by itself.
- Camera, cursor and selected source IDs would be ephemeral, view-scoped signals.
  The receiving app would display the signals only for a matching source and
  compatible view. It would keep local camera and selection unless the user
  explicitly follows a participant. Remote signals would not enter the store,
  local undo, checkpoints or exports.
- A per-session monotonic sequence would discard delayed and duplicate presence.
  A reconnect would receive current permitted presence and send a fresh local
  announcement. Credentials, logout and membership changes would start a new
  session generation. Expiry, disconnection and rights revocation would clear
  overlays without replaying old updates.
- The app would determine which presence fields it shares, with a visible
  participation control. The transport would validate room membership on send
  and receipt. Source labels, graph payloads, query text, checkpoints and
  credentials stay outside presence. Publish no telemetry that records cursor
  trails or source identifiers by default.

## Authority and conflicts for a later mutation slice

The app's authoritative service would validate each command's actor, target,
permissions, unique operation ID and expected record revision. It would publish
one ordered canonical sequence. Reject overlapping writes with a conflict
result and current record. Preserve an unrelated accepted write. Deleted IDs
and absent endpoints need explicit validation and must not silently resurrect
from an old command. Both clients would reconcile an authoritative snapshot
and subsequent operations through the public store batch API. Admission
failures or gaps would request a snapshot before later updates apply.

On reconnect, clients would fetch the current authorized sequence and snapshot
or replay the permitted missing operations. A presence-only client has no
pending writes. A later edit client would show rejected or unresolved intents
and deduplicate retried operation IDs. A user's undo would request a checked
inverse of the user's accepted operation. Unrelated remote changes stay in the
store. A conflicting remote change prevents that inverse until the user reviews
the current record. Local view history continues to restore view state against
the current canonical source.

## Revisit

Start a presence-only optional package when a host can exercise two authorized
actors, an unauthorized observer, reconnection, revocation and source switching.
Use a two-Page Chromium example with a fake transport for delayed, duplicate
and out-of-order presence, plus one installed host transport for permission
and expiry behavior. Verify that receiving presence changes no source version,
positions, local selection or undo history. Shared mutation should follow only
once one editing workflow can name the authoritative record and exercise the
conflict and undo outcomes above.

Repository references

- [SDK ownership](../concepts/sdk-boundaries.md), [editing](../guides/editing.md) and [saved views](../concepts/saved-views.md)
- [Public graph store](https://github.com/kwitosse/graphspotlight/blob/a63d30c/packages/core/src/graph-store.ts)

# Local integration inspector

Record which filter and style rules hide or color a node. Use this while
debugging your integration; recording is off by default.

The [integration inspector example](/vanilla/integration-inspector/index.html) runs
one three-node engine. Enable recording, then choose **Apply filter** and **Apply
competing fills**. The source retains three nodes while the committed view has
two. The missing service's own predicate returned false; its incident connection
is removed through its excluded endpoint. Two actual appearance callbacks offer
blue and then amber for the visible node's `node.fill` rule basis. The plain node
has no contribution. Theme, item overrides, interaction winners and physical
paint are outside this explanation; generic provenance is unavailable.

The application helper imports only public engine APIs. Recording defaults to
disabled, with no inspector listeners, timers, clocks or polling. Own callbacks
keep no evidence while disabled. Reads and exports never invoke predicates,
appearances, rendering, picking or refresh. Evidence records its recording
generation, source/view versions, internal committed view identity and fixture
configuration revision. A later unrelated evaluation invalidates the old trace (the scalar callback change
count remains visible in the packet);
only a successfully completed normal action promotes a candidate. A failed style
attempt retains historical evidence. A failed filter candidate can leave the old
view current: the displayed view status comes from the public view state, never
from an inference that every failure makes a view stale.

Use **Start pending layout**, then a scenario or explicit completion/cancellation.
The bounded local lifecycle history correlates public event run IDs with returned
handles. It separates completed, graph/view/geometry stale reasons, superseded,
explicitly cancelled, destroyed and failed; failure comes from a real rejected
layout, never error text parsing. Missing starts and observation across recording generations cannot establish a
new handle correlation. Missing observations cannot explain a job.
At most sixteen lifecycle job records and sixteen diagnostic history entries
are retained, with visible eviction counts. No internal layout phases or worker
execution are claimed.

Disable removes listeners and invalidates unfinished candidates; re-enable uses
a fresh generation. Reset clears evidence without cancelling jobs. Inspector
dispose is idempotent and leaves the engine and pending jobs alone. Its copied
scalars remain historical; it cannot reactivate. Normal action availability uses
the current safe engine diagnostic boundary separately, so destroying the engine
after inspector disposal still disables its actions. Engine destroy is separate:
afterward only the safe diagnostics boundary and copied evidence are read.

**Run a separate test case** imports the existing
[synthetic support recipe](../support-reproduction.md), with browser runtime and
recording disabled. This is not replay of the current engine. Failures remain
failed/incomplete, and an app-owned async gate prevents completion after page teardown from updating
the UI.
**Preview local JSON** creates an explicit scalar allowlist and fixed synthetic
scenario summaries; **Download previewed JSON** downloads exactly that preview.
There are no source graphs, labels, item/rule/job IDs, callback source, asset
URLs, error objects/messages, credentials, telemetry or uploads. The export has
its own `graphora-integration-inspector/v1` schema and `three-node/v1` fixture
marker; build metadata and generic provenance stay unavailable.

The [original HTML source](../../source/examples/vanilla/integration-inspector/index.html.txt.html)
is served as plain text so its unchanged relative references are inspectable,
not treated as another runnable page. The catalog source entry links the TypeScript
entrypoint; its helper, fixture, async gate and stylesheet are shipped alongside it.

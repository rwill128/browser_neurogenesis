# Shared engine location

The editable source lives in [the full simulation](sim-server/public/full-sim/).
Both the classic browser view and the [Observatory](sim-server/public/observatory/) use its physics, organism classes and world lifecycle.

The root `js/` modules forward the prior import paths to that same source. They keep Node harness tools, the simulation server and older imports working from a fresh clone. The root stylesheet also forwards to the classic UI. There is no separate checkout or symlink to maintain.

When changing the engine, edit `sim-server/public/full-sim/js/` and test with `node --test node-harness/tests/*.test.mjs`. Keep browser imports within `sim-server/public/` so the deployed bundle is self-contained. See [Workstreams](WORKSTREAMS.md) for the other entry points.

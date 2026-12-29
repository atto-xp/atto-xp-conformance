# Suite layout invariants (pairing, runner reference, reachability, Python freeze)

The conformance suite's value depends on every model in `lib/` actually being
exercised by a test that a runner really executes, and on the suite not
quietly growing a second language. `tools/conformance_suite_guard.rs` checks
that contract textually, with no dependencies and no Node runtime.

Four invariants, per tracked file:

- **Pairing.** Every `lib/<name>.mjs` has a paired test file:
  `tests/<name>.test.mjs`, or `tests/standalone/<name>.test.mjs` when the
  test belongs to a dedicated workflow lane (currently
  `lib/ui_lifecycle_trace.mjs`). The standalone split is deliberate and
  kept: the test executes `.build/ui_lifecycle_trace`, a sanitizer-built
  binary from vendored sources that only `ui-lifecycle-reference.yml`
  builds (with exact-head and `SHA256SUMS` verification). `make test`
  never builds it, so folding the test into the `tests/*.test.mjs` glob
  would break `make test`.
- **Runner reference.** Every `*.test.mjs` either imports `node:test`
  directly, or is a self-verifying wrapper that imports a relative `.mjs`
  module — the `mobile_delivery_quiescence.test.mjs` pattern, where the
  imported formal module throws at load time and module evaluation failing
  *is* the gate.
- **Reachability.** Every `*.test.mjs` sits directly under `tests/` or
  `tests/native/`, which the Makefile covers with
  `node --test tests/*.test.mjs tests/native/*.test.mjs`; files under
  `tests/standalone/` are a workflow-only lane and must have their file
  name appear verbatim in a tracked workflow runner line (currently
  `tests/standalone/ui_lifecycle_trace.test.mjs`, run by
  `ui-lifecycle-reference.yml`) — a Makefile mention does not admit them;
  anything deeper must have its file name appear verbatim in a Makefile or
  workflow runner line. If the Makefile loses that glob line, the guard
  fails closed instead of silently mis-admitting files.
- **Python freeze.** Zero `.py` files are admitted. The former migration
  debt (`ci/verify_closed_vendor.py` and
  `tests/test_closed_vendor_policy.py`) was ported to Rust
  (`ci/verify_closed_vendor.rs`, with a `rustc --test` harness) and
  deleted; any Python file fails the sweep.

Runner map at this head: `make test` executes `tests/*.test.mjs` and
`tests/native/*.test.mjs`; `ui-lifecycle-reference.yml` executes the
standalone trace test; `closed-vendor-integrity.yml` executes the Rust
vendor checks (`ci/verify_closed_vendor.rs`). The guard does not re-run
any of them.

**Evidence ceiling:** TEXTUAL_LAYOUT_ONLY. The guard reads file bytes and
Git's tracked-file list; it runs no test, imports no module, and proves
nothing about whether a model refines the native host or whether two
models agree. Pairing proves a test file *exists* next to a module, not
that it exercises anything meaningful. The Python freeze proves a count,
not that the two Python files are correct — see the migration issue for
that.

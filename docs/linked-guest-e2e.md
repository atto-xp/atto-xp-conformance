# Linked committed-IR guest lifecycle E2E

This suite drives the checked-in counter and navigation LLVM IR through the real guest ABI glue, native AttoXP runtime, and recording adapter. It complements, rather than replaces, the synthetic negative guest harness.

## Running the tests

- make test — parity smoke and both linked guest E2E programs, plus the existing host negative contract.
- make e2e APP=counter — linked counter lifecycle integration.
- make e2e APP=navigation — linked navigation lifecycle integration.
- make asan — native negative tests and both linked guest E2E programs with ASan/UBSan instrumentation on native runtime source and host adapter.
- make tsan — existing native negative TSan target only.

Each E2E guest runs 128 two-scene lifecycle rounds, with eight additional live guest press/drain cycles per round. The Makefile requires five distinct exact output markers and an exit code of zero. Assertions are forcibly enabled with -UNDEBUG.

The tests cover cross-scene event token rejection, wrong UI-thread drain denial without consuming the queue, native view diff/commit after guest transitions, pending callback cancellation on close, and stale-token denial after app destruction and new app allocation.

## Evidence ceiling and limitations

The maximum claim from this suite is LINKED_COMMITTED_IR_HOST_ONLY. The IR is a checked-in fixture. This is not a fresh, independently authenticated AttoLang compiler output or a complete source-input closure attestation. The in-memory host adapter is not UIKit, Android, GTK, AppKit or Win32. No simulator, emulator, device, signing or real callback quiescence proof is established.

Treat zero-step GitHub Actions results as NOT_EXECUTED. Before review or merge, obtain an exact-head hosted run with assigned runner, executed steps, run/job/attempt IDs, exact commit SHA and tree, verified fixture hashes, and independent approving review. Native platform callback ownership remains a separate prerequisite.

No copying of private compiler source or weakening of branch rules is needed.

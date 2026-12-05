# Host-native scene lifecycle trace conformance (not compiled AttoLang)

The new C fixture runs the hash-pinned vendored **production AttoXP C
runtime** with an in-process synthetic **C scalar guest** and a recording
native adapter. This is not a native platform view or approved compiler.

Two independent scene sessions run identical events: start at zero, queue two
presses, drain to two, deny a foreign token, enqueue another press, close,
deny a late callback, and drain after close without changing state.

Every transition produces an ordered HOST_TRACE record with exact result,
state, revision, pending events, displayed view and deterministic FNV trace.
Random native capability tokens are intentionally omitted. The independent
JavaScript verifier checks exact ordering, bounded/canonical record format,
unchanged state while work is queued, committed state after drain, unchanged
state after closure, cross-scene denial and equality across fresh sessions.

The dedicated hosted workflow builds **real vendored runtime C** under
ASan/UBSan, verifies SHA256SUMS and exact HEAD/tree, and runs adversarial
JavaScript trace mutations. It additionally changes the real C runtime
closed-scene press guard and requires the resulting executable C test to fail.

This evidence is explicitly HOST_NATIVE_C_UI_LIFECYCLE_REVIEW_REQUIRED, with
OFFICIAL_ATTO_COMPILER=NOT_EXECUTED. Neither committed LLVM IR nor a C guest
double establishes compiler-produced AttoLang execution, UIKit/Android
Views device execution or five-backend parity.

Update vendored runtime sources only after independent approvals of
runtime PR #12 (https://github.com/atto-xp/atto-xp-runtime/pull/12)
and runtime PR #10 (https://github.com/atto-xp/atto-xp-runtime/pull/10),
then revalidate hashes and run this checker again. The separately authorized
official compiler admission is in
https://github.com/atto-xp/atto-xp-abi/pull/13.

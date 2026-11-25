# Formal verification: AttoXP host-refinement tranche

AttoXP relies on **authenticated native authority**, not guest-supplied handles, and must not confuse its host-reference verification with compiled AttoLang/mobile-device evidence.

## Proof obligations and execution

| Owner | Executable check | Quantified bound | What is actually tested |
| --- | --- | --- | --- |
| atto-xp-runtime | `make test` and `make asan` | 7^5 = **16,807** ordered traces | Calls the **real C host handle-table API**: pin, unpin, revoke, close, foreign owner, nonce replay |
| atto-xp-ui | `make test` | Eight actions, breadth-first to depth 7 | Differential checks the **real JavaScript SceneTransaction host reference** against independent state transitions; includes stale and rollback mutants |
| atto-xp-conformance | `make test` | 2 targets × 5 stages × 32 flag combinations = **320**, plus 50 stage edits and 40 non-pass cases | Calls the real receipt-gate implementation, proving syntactic evidence claims cannot silently escalate |

These checks are finite-state **bounded model/refinement tests**, not exhaustive proofs for arbitrary queues, native concurrency, or all integer ranges. A fixed search bound must never be presented as unbounded model checking.

### Required safety invariants

1. A handle token issued to an app/scene/actor never authorizes a different actor; stale, revoked and scene-closed generations cannot grant new access.
2. An already-authorized pin can settle once after revoke or close, while duplicate settlement and forged tickets are rejected.
3. No scene transaction partially commits when a later operation is invalid. Revision increments exactly once after a successful complete batch; stale expected revisions cannot overwrite newer state.
4. CI receipts have a strict stage lattice (host reference → ABI linked → real AttoLang guest → simulator → physical device). Host-only evidence must never promote merely because strings and booleans were changed.
5. An unexecuted, zero-step, wrong-head, fake artifact or unreviewed run is **not** proof of any platform-specific capability.

### Next solver-backed and native gates (not executed here)

- Add TLC/Apalache or Alloy checking of callback lifecycle, queue cancellation, scene closure and permission revocation; include explicit fairness and resource bounds, with failing mutant/witness examples.
- Run Kani or CBMC on handle-table serialization/integer overflow where tooling supports the C/Rust implementation, and ASan/UBSan/TSan under supported hosts.
- Execute compiler-produced `.atto` guest fixtures and record exact source/tree SHA, compiler binary/source SHA, native ABI artifact hash, host/adaptor, full run/job/step provenance and per-negative outcomes.
- Run Android emulator, iOS simulator and physical-device negative tests separately; only those can establish platform adapter behavior.

**Evidence classification:** L0 proposal, L1 host model checked, L2 actual solver/temporal proof, L3 compiled guest executed, L4 live platform executed. L1 is not L2, L3, or L4. Do not merge evidence categories.

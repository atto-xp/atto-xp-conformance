# M1 evidence gate: NON-PROMOTING

`lib/receipt_gate.mjs` validates canonical JSON and exact field sets,
target-to-adapter mapping, source commit and tree digests, fixture digests,
nonempty unique executed-step names, compiler binary/source provenance and
simulator-vs-hardware labels. It deliberately returns `REVIEW_REQUIRED`
for every well-shaped PASS claim and `NOT_PROMOTED` for non-PASS.

This verifier **cannot authenticate** GitHub job IDs or actual executed
steps, compiler output, physical hardware, code signing or independent
review. All values are provided by the caller. It is therefore NEVER a
promotion authority, even if host-local unit tests pass.

The negative matrix is an authored test plan, not execution evidence:
every case starts `NOT_EXECUTED`. No private code should be mirrored from
the original conformance organization without separate authorization.

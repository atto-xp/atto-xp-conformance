# AttoXP authenticated CI metadata gate (read-only)

Run only **after** the target GitHub Actions workflow has completed. The verifier reads GitHub REST v2022-11-28 using a short-lived read-only `GITHUB_TOKEN` with access to the exact source repository and Actions metadata. It never modifies GitHub or publishes the token.

```bash
GITHUB_TOKEN="$TOKEN" node scripts/verify_github_run.mjs receipt.json provenance-v2.json
```

The supplied receipt must use canonical JSON (no whitespace, duplicates, or alternate numeric encodings). Compiler guest stages and higher **require** `attolang.atto-xp.guest-provenance/2` and `sourceHashFormat=atto-xp-source-set-v2`. The old ambiguous source concatenation hash is rejected.

The verifier cross-checks: exact originating repository, immutable run head SHA, run attempt and final success; the Git commit's **tree SHA**; a complete one-page job inventory (fails closed for more than 100 jobs); matching job ID, head, attempt, completion, every ordered successful job step; and the receipt's claimed job steps. Failed, skipped, zero-step, incomplete or unauthorized runs cannot promote.

A matching authenticated GitHub API response is **still `REVIEW_REQUIRED`**, never `PASS`: it does not independently hash the compiler-produced binary, prove the source tree compiled into the artifact, validate a signed attestation, or execute native AttoLang on a device. Independent artifact attestation and mobile/desktop negative tests are mandatory before release. This verification is not invoked automatically on its own currently in-progress job because an in-progress run cannot honestly have a completed outcome.

Unit tests use intentionally synthetic API responses and do **not** claim to have authenticated a real external run. See issues #10 and build issue #7 for remaining release blockers.

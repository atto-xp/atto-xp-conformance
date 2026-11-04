# Actual fixture-byte SHA256 verification

`verifyFixtureBytes` compares the SHA256 of supplied source bytes to a
claimed digest under a 64-KiB bound and uses constant-time comparison.
A match is classified `FIXTURE_BYTES_MATCH_UNAUTHENTICATED`: a digest
match does not establish compiler execution, private-source authorization,
GitHub Actions job identity, or physical hardware. This is explicitly a
preflight proof of content identity only, not a release gate.

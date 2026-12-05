# Vendored code closure (offline integrity, not upstream provenance)

AttoXP previously ran sha256sum -c against every listed vendor source, but
did not reject an additional native C/LLVM/JS file omitted from the manifest.
An unlisted source could be accidentally compiled, included in a package, or
used as an unauthorized replacement without invalidating listed checksums.

ci/verify_closed_vendor.py now requires:
- vendor.lock has unique, canonical source repository/commit pins;
- vendor.txt has canonical, nontraversing and unique source paths;
- SHA256SUMS has exactly the same paths in the same order;
- all and only those files plus three metadata files exist, with no symlinks;
- every listed file's bytes match its digest and file count/size quota.

The host workflow tests physical copies of the *actual vendored snapshot*,
injects an unlisted C source, and demands a named counterexample when the
production closure predicate is deliberately mutated away.

**Evidence ceiling:** VENDOR_INTERNAL_INTEGRITY_HOST_ONLY. This does *not*
prove the pinned SHA represents an authorized upstream Git commit or that
vendored files equal its tree. Such source provenance needs independent exact
Git blob/tree checking during the approved sync; no automatic upstream
pull/mirror is performed here. Do not update downstream vendored dependencies
from draft ABI/runtime PRs before they are independently reviewed.

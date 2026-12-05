#!/usr/bin/env python3
"""Fail-closed, **offline** AttoXP vendor tree closure and byte integrity.

This validates a vendored snapshot's internal lock, inventory, and byte
integrity. It does NOT authenticate that the lock's commit matches GitHub.
"""
import hashlib
from pathlib import Path
import re
import sys

REPO = re.compile(r"atto-xp-[a-z0-9-]+\Z")
SHA40 = re.compile(r"[0-9a-f]{40}\Z")
SHA64 = re.compile(r"[0-9a-f]{64}\Z")
SEGMENT = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*\Z")
METADATA = {"SHA256SUMS", "vendor.txt", "vendor.lock"}

class VendorError(Exception):
    pass

def fail(reason):
    raise VendorError(reason)

def lines(path, maximum=128 * 1024):
    if path.is_symlink() or not path.is_file():
        fail("vendor metadata missing or symlinked")
    with path.open("rb") as stream:
        raw = stream.read(maximum + 1)
    if not raw or len(raw) > maximum or not raw.endswith(b"\n") or b"\r" in raw:
        fail("invalid vendor metadata length/line ending")
    try:
        return raw.decode("ascii").splitlines()
    except UnicodeError:
        fail("vendor metadata is not ASCII")

def path_ok(path):
    return (path and not path.startswith("/") and
            all(SEGMENT.fullmatch(p) and p not in (".", "..")
                for p in path.split("/")))

def verify(root):
    root = Path(root)
    if root.is_symlink() or not root.is_dir():
        fail("invalid vendor root")
    locked = {}
    for line in lines(root / "vendor.lock"):
        parts = line.split(" ")
        if (len(parts) != 2 or not REPO.fullmatch(parts[0]) or
                not SHA40.fullmatch(parts[1]) or parts[0] in locked):
            fail("malformed or duplicate pinned source commit")
        locked[parts[0]] = parts[1]

    inventory = []
    for line in lines(root / "vendor.txt"):
        parts = line.split(" ")
        if (len(parts) != 2 or not REPO.fullmatch(parts[0]) or
                not path_ok(parts[1])):
            fail("malformed/unsafe vendor inventory path")
        rel = parts[0] + "/" + parts[1]
        if rel in inventory:
            fail("duplicate vendor inventory path")
        inventory.append(rel)
    if not inventory or len(inventory) > 512:
        fail("invalid vendored file quota")
    repos = set(item.split("/")[0] for item in inventory)
    if set(locked) != repos:
        fail("vendor lock repository mismatch")

    expected = {}
    for line in lines(root / "SHA256SUMS"):
        parts = line.split("  ")
        if len(parts) != 2 or not SHA64.fullmatch(parts[0]):
            fail("malformed vendor SHA256SUMS")
        path = parts[1]
        if not path_ok(path) or path in expected:
            fail("duplicated or unsafe SHA256SUMS path")
        expected[path] = parts[0]
    if list(expected) != inventory:
        fail("vendor inventory and SHA256SUMS differ in path or order")

    actual = set()
    for path in root.rglob("*"):
        rel = path.relative_to(root).as_posix()
        if path.is_symlink():
            fail("vendored symlink forbidden: " + rel)
        if path.is_dir():
            continue
        if not path.is_file():
            fail("non-regular vendor entry: " + rel)
        actual.add(rel)
    listed = set(expected) | METADATA
    if actual != listed:
        fail("unlisted or missing vendored source: " + repr(sorted(actual ^ listed)))
    for name in inventory:
        file = root / name
        if file.stat().st_size > 8 * 1024 * 1024:
            fail("oversized vendored file")
        digest = hashlib.sha256(file.read_bytes()).hexdigest()
        if digest != expected[name]:
            fail("vendored file digest mismatch: " + name)
    return (len(inventory), len(locked))

def main():
    if len(sys.argv) != 2:
        print("usage: verify_closed_vendor.py vendor/attoxp", file=sys.stderr)
        return 2
    try:
        files, repos = verify(Path(sys.argv[1]))
    except VendorError as e:
        print("ATTOXP_VENDOR_CLOSURE=DENIED: " + str(e), file=sys.stderr)
        return 3
    print(f"ATTOXP_VENDOR_CLOSURE_HOST_ONLY=PASS files={files} repos={repos}")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())

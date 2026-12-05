#!/usr/bin/env python3
"""Test the actual reviewed vendored tree, then mutate physical copies."""
import importlib.util
from pathlib import Path
import shutil
import tempfile
import unittest

SOURCE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("closed_vendor", SOURCE / "ci" / "verify_closed_vendor.py")
model = importlib.util.module_from_spec(spec)
spec.loader.exec_module(model)

class VendorClosureTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.copy = Path(self.tmp.name) / "vendor"
        shutil.copytree(SOURCE / "vendor" / "attoxp", self.copy)

    def assertDenied(self, fragment):
        with self.assertRaisesRegex(model.VendorError, fragment):
            model.verify(self.copy)

    def test_actual_committed_vendor_is_closed(self):
        self.assertEqual(model.verify(SOURCE / "vendor" / "attoxp"), (19, 4))
        self.assertEqual(model.verify(self.copy), (19, 4))

    def test_extra_unmanifested_native_c_cannot_hide(self):
        p = self.copy / "atto-xp-abi" / "native" / "unreviewed.c"
        p.write_text("int injected(void) { return 1; }\n")
        self.assertDenied("unlisted or missing")

    def test_extra_unmanifested_llvm_cannot_hide(self):
        p = self.copy / "atto-xp-examples" / "guest" / "unreviewed.ll"
        p.write_text("define i32 @main() { ret i32 0 }\n")
        self.assertDenied("unlisted or missing")

    def test_missing_and_tampered_source_denied(self):
        p = self.copy / "atto-xp-abi" / "native" / "attoxp_wire.c"
        p.unlink()
        self.assertDenied("unlisted or missing")
        shutil.copy2(SOURCE / "vendor" / "attoxp" / "atto-xp-abi" /
                     "native" / "attoxp_wire.c", p)
        p.write_bytes(p.read_bytes() + b"\n")
        self.assertDenied("digest mismatch")

    def test_duplicate_and_traversal_in_inventory_denied(self):
        manifest = self.copy / "vendor.txt"
        original = manifest.read_text()
        manifest.write_text(original + original.splitlines()[0] + "\n")
        self.assertDenied("duplicate vendor inventory")
        manifest.write_text(original.replace("include/attoxp_guest_abi_v1.h",
                                             "../outside.h"))
        self.assertDenied("unsafe vendor inventory")

    def test_duplicate_lock_or_wrong_sha_denied(self):
        f = self.copy / "vendor.lock"
        old = f.read_text()
        f.write_text(old + old.splitlines()[0] + "\n")
        self.assertDenied("duplicate pinned source")
        first = old.splitlines()[0]
        name, pinned = first.split(" ")
        self.assertEqual(len(pinned), 40)
        f.write_text(old.replace(first, name + " " + "x" * 40, 1))
        self.assertDenied("malformed or duplicate")

    def test_manifest_missing_entry_denied(self):
        f = self.copy / "SHA256SUMS"
        f.write_text("\n".join(f.read_text().splitlines()[:-1]) + "\n")
        self.assertDenied("inventory and SHA256SUMS differ")

    def test_manifest_extra_bytes_denied(self):
        f = self.copy / "SHA256SUMS"
        f.write_text(f.read_text() + ("0" * 64) + "  atto-xp-abi/native/evil.c\n")
        self.assertDenied("inventory and SHA256SUMS differ")

    def test_symlink_vendor_entry_denied(self):
        link = self.copy / "atto-xp-abi" / "native" / "evil-link.c"
        link.symlink_to("attoxp_wire.c")
        self.assertDenied("symlink")

    def test_metadata_byte_limit_and_noncanonical_line_endings(self):
        lock = self.copy / "vendor.lock"
        original = lock.read_bytes()
        lock.write_bytes(original.replace(b"\n", b"\r\n"))
        self.assertDenied("invalid vendor metadata")
        lock.write_bytes(b"x" * (128 * 1024 + 1) + b"\n")
        self.assertDenied("invalid vendor metadata")

    def test_unexpected_metadata_denied(self):
        (self.copy / "README.txt").write_text("unreviewed\n")
        self.assertDenied("unlisted or missing")

if __name__ == "__main__":
    result = unittest.main(verbosity=2, exit=False)
    if not result.result.wasSuccessful():
        raise SystemExit(1)
    print("ATTOXP_CLOSED_VENDOR_SOURCE_POLICY_TESTS=PASS")

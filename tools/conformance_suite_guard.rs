//! Dependency-free hygiene guard for the conformance test suite layout.
//! Textual only: it reads tracked file bytes and cannot run node, execute a
//! single test, or prove any model refines the native host. It exists so the
//! suite's structural contract stays checkable without a Node runtime:
//!
//! 1. Pairing: every tracked `lib/<name>.mjs` has a paired test file,
//!    `tests/<name>.test.mjs` or `tests/standalone/<name>.test.mjs`.
//! 2. Runner reference: every tracked `*.test.mjs` either imports
//!    `node:test` or is a self-verifying wrapper that imports a relative
//!    `.mjs` module (the `mobile_delivery_quiescence.test.mjs` pattern,
//!    where module evaluation failing the invariant is the gate).
//! 3. Reachability: every `*.test.mjs` sits directly under `tests/` or
//!    `tests/native/` (the Makefile's `node --test` globs), sits under
//!    `tests/standalone/` and is named verbatim in a tracked workflow
//!    runner line (the standalone lane is workflow-only: its test executes
//!    a sanitizer-built binary that `make test` never builds), or its file
//!    name appears verbatim in a tracked Makefile or workflow runner line.
//! 4. Python freeze: every tracked `*.py` is in the two-entry migration
//!    debt allowlist; new Python fails closed (org runs Rust-first).
//!
//! rustc --edition=2021 -D warnings --test tools/conformance_suite_guard.rs -o t && ./t
//! rustc --edition=2021 -D warnings tools/conformance_suite_guard.rs -o guard && ./guard --all
use std::env;
use std::fs;
use std::path::Path;
use std::process::{Command, ExitCode};

/// The two tracked Python files that predate the Rust-first rule. They are
/// migration debt (port with golden parity, then delete), never a pattern to
/// extend. A third `.py` file fails closed until a human extends this list.
const PYTHON_MIGRATION_DEBT: [&str; 2] = [
    "ci/verify_closed_vendor.py",
    "tests/test_closed_vendor_policy.py",
];

/// The Makefile glob the reachability rule relies on. If this line ever
/// disappears from the Makefile, the rule's premise breaks and the sweep
/// fails closed rather than silently mis-admitting files.
const MAKEFILE_GLOB_PREMISE: &str = "node --test tests/*.test.mjs tests/native/*.test.mjs";

fn file_stem(path: &str) -> &str {
    Path::new(path)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
}

/// Invariant 1: every lib module has a paired test file.
fn check_pairing(lib_paths: &[String], test_paths: &[String]) -> Vec<String> {
    let mut problems = Vec::new();
    for lib in lib_paths {
        let stem = file_stem(lib);
        if stem.is_empty() {
            problems.push(format!("{lib}: cannot derive a module name from the file stem"));
            continue;
        }
        let in_tests = format!("tests/{stem}.test.mjs");
        let in_standalone = format!("tests/standalone/{stem}.test.mjs");
        if !test_paths.iter().any(|t| *t == in_tests || *t == in_standalone) {
            problems.push(format!(
                "{lib}: no paired test (expected `{in_tests}` or `{in_standalone}`)"
            ));
        }
    }
    problems
}

/// Invariant 2: every test file references node's test runner directly or is
/// a self-verifying wrapper importing a relative `.mjs` module.
fn check_runner_reference(path: &str, text: &str) -> Vec<String> {
    if text.contains("node:test") {
        return Vec::new();
    }
    let is_wrapper = text.lines().any(|line| {
        let trimmed = line.trim();
        if !trimmed.starts_with("import ") {
            return false;
        }
        let relative = trimmed.contains("from './")
            || trimmed.contains("from '../")
            || trimmed.contains("import './")
            || trimmed.contains("import '../");
        relative && trimmed.contains(".mjs")
    });
    if is_wrapper {
        return Vec::new();
    }
    vec![format!(
        "{path}: references neither `node:test` nor a relative `.mjs` module import"
    )]
}

/// Invariant 3: every test file is reachable from a runner. Files directly
/// under `tests/` or `tests/native/` are covered by the Makefile globs.
/// Files under `tests/standalone/` are a workflow-only lane: they execute
/// a binary built by their workflow (sanitizers, vendored sources), which
/// `make test` never builds, so they must be named in a tracked workflow
/// runner line — a Makefile mention does not admit them. Anything deeper
/// must be named in a Makefile or workflow line.
fn check_reachability(path: &str, makefile_text: &str, workflow_texts: &[String]) -> Vec<String> {
    let candidate = Path::new(path);
    let parent = candidate.parent().and_then(|p| p.to_str()).unwrap_or("");
    if parent == "tests" || parent == "tests/native" {
        return Vec::new();
    }
    let basename = candidate
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(path);
    if parent == "tests/standalone" {
        if workflow_texts.iter().any(|text| text.contains(basename)) {
            return Vec::new();
        }
        return vec![format!(
            "{path}: standalone-lane test must be named verbatim in a tracked workflow \
             runner line (the standalone lane is workflow-only; `make test` never builds \
             its binary)"
        )];
    }
    if makefile_text.contains(basename)
        || workflow_texts.iter().any(|text| text.contains(basename))
    {
        return Vec::new();
    }
    vec![format!(
        "{path}: not under the Makefile `node --test` globs and its name appears in no \
         Makefile or workflow runner line"
    )]
}

/// Invariant 4: no new Python beyond the frozen migration-debt allowlist.
fn check_python_freeze(py_paths: &[String]) -> Vec<String> {
    py_paths
        .iter()
        .filter(|path| !PYTHON_MIGRATION_DEBT.contains(&path.as_str()))
        .map(|path| {
            format!(
                "{path}: new Python file; the org runs Rust-first (SHARED.md migration rules) \
                 — port to Rust or extend the guard's debt allowlist deliberately"
            )
        })
        .collect()
}

fn tracked_paths() -> Result<Vec<String>, String> {
    let output = Command::new("git")
        .args(["ls-files", "-z", "--cached"])
        .output()
        .map_err(|e| format!("cannot list tracked Git sources: {e}"))?;
    if !output.status.success() {
        return Err("git ls-files failed; no trusted checkout".into());
    }
    let mut paths = Vec::new();
    for raw in output.stdout.split(|&b| b == 0).filter(|p| !p.is_empty()) {
        paths.push(
            std::str::from_utf8(raw)
                .map_err(|_| "tracked path is not UTF-8".to_owned())?
                .to_owned(),
        );
    }
    paths.sort();
    Ok(paths)
}

fn read(path: &str) -> Result<String, String> {
    fs::read_to_string(path).map_err(|e| format!("{path}: cannot read: {e}"))
}

fn run_all() -> ExitCode {
    let all = match tracked_paths() {
        Ok(paths) => paths,
        Err(e) => {
            eprintln!("conformance_suite_guard: {e}");
            return ExitCode::FAILURE;
        }
    };
    let lib_paths: Vec<String> = all
        .iter()
        .filter(|p| {
            Path::new(p).parent().is_some_and(|parent| parent == Path::new("lib"))
                && Path::new(p).extension().is_some_and(|e| e == "mjs")
        })
        .cloned()
        .collect();
    let test_paths: Vec<String> = all
        .iter()
        .filter(|p| p.ends_with(".test.mjs"))
        .cloned()
        .collect();
    let py_paths: Vec<String> = all
        .iter()
        .filter(|p| Path::new(p).extension().is_some_and(|e| e == "py"))
        .cloned()
        .collect();
    let workflow_paths: Vec<String> = all
        .iter()
        .filter(|p| {
            Path::new(p).parent().is_some_and(|parent| parent == Path::new(".github/workflows"))
                && Path::new(p)
                    .extension()
                    .is_some_and(|e| e == "yml" || e == "yaml")
        })
        .cloned()
        .collect();
    if lib_paths.is_empty() {
        eprintln!("conformance_suite_guard: no tracked lib/*.mjs modules; refuse vacuous sweep");
        return ExitCode::FAILURE;
    }
    if test_paths.is_empty() {
        eprintln!("conformance_suite_guard: no tracked *.test.mjs files; refuse vacuous sweep");
        return ExitCode::FAILURE;
    }
    let makefile = match read("Makefile") {
        Ok(text) => text,
        Err(e) => {
            eprintln!("conformance_suite_guard: {e}");
            return ExitCode::FAILURE;
        }
    };
    if !makefile.contains(MAKEFILE_GLOB_PREMISE) {
        eprintln!(
            "conformance_suite_guard: Makefile lost its `{MAKEFILE_GLOB_PREMISE}` line; \
             the reachability rule's premise no longer holds"
        );
        return ExitCode::FAILURE;
    }
    let mut workflow_texts = Vec::new();
    for path in &workflow_paths {
        match read(path) {
            Ok(text) => workflow_texts.push(text),
            Err(e) => {
                eprintln!("conformance_suite_guard: {e}");
                return ExitCode::FAILURE;
            }
        }
    }

    let mut problems = check_pairing(&lib_paths, &test_paths);
    for path in &test_paths {
        let text = match read(path) {
            Ok(text) => text,
            Err(e) => {
                eprintln!("conformance_suite_guard: {e}");
                return ExitCode::FAILURE;
            }
        };
        problems.extend(check_runner_reference(path, &text));
        problems.extend(check_reachability(path, &makefile, &workflow_texts));
    }
    problems.extend(check_python_freeze(&py_paths));

    if !problems.is_empty() {
        for problem in &problems {
            eprintln!("{problem}");
        }
        eprintln!(
            "conformance_suite_guard: {} problem(s) across {} lib modules and {} test files",
            problems.len(),
            lib_paths.len(),
            test_paths.len()
        );
        ExitCode::FAILURE
    } else {
        println!(
            "ATTOXP_CONFORMANCE_SUITE_PASS lib={} tests={} python_debt={} class=textual-layout-only",
            lib_paths.len(),
            test_paths.len(),
            py_paths.len()
        );
        ExitCode::SUCCESS
    }
}

fn main() -> ExitCode {
    match env::args().nth(1).as_deref() {
        Some("--all") => run_all(),
        Some(other) => {
            eprintln!(
                "conformance_suite_guard: unknown argument {other} (expected --all)"
            );
            ExitCode::FAILURE
        }
        None => {
            eprintln!("usage: conformance_suite_guard --all");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{check_pairing, check_python_freeze, check_reachability, check_runner_reference};

    fn s(items: &[&str]) -> Vec<String> {
        items.iter().map(|i| (*i).to_owned()).collect()
    }

    #[test]
    fn pairing_admits_tests_directory_match() {
        let problems = check_pairing(&s(&["lib/actor_termination.mjs"]), &s(&["tests/actor_termination.test.mjs"]));
        assert!(problems.is_empty(), "{problems:?}");
    }

    #[test]
    fn pairing_admits_standalone_match() {
        let problems = check_pairing(&s(&["lib/ui_lifecycle_trace.mjs"]), &s(&["tests/standalone/ui_lifecycle_trace.test.mjs"]));
        assert!(problems.is_empty(), "{problems:?}");
    }

    #[test]
    fn pairing_rejects_unpaired_module() {
        let problems = check_pairing(&s(&["lib/orphan.mjs"]), &s(&["tests/other.test.mjs"]));
        assert_eq!(problems.len(), 1);
        assert!(problems[0].contains("tests/orphan.test.mjs"), "{problems:?}");
    }

    #[test]
    fn runner_reference_admits_node_test_import() {
        let problems = check_runner_reference("tests/a.test.mjs", "import test from 'node:test';\n");
        assert!(problems.is_empty(), "{problems:?}");
    }

    #[test]
    fn runner_reference_admits_self_verifying_wrapper() {
        let text = "// wrapper\nimport '../formal/mobile_delivery_quiescence.mjs';\n";
        let problems = check_runner_reference("tests/b.test.mjs", text);
        assert!(problems.is_empty(), "{problems:?}");
    }

    #[test]
    fn runner_reference_admits_from_clause_wrapper() {
        let text = "import {assess} from '../lib/formal_evidence.mjs';\n";
        let problems = check_runner_reference("tests/b2.test.mjs", text);
        assert!(problems.is_empty(), "{problems:?}");
    }

    #[test]
    fn runner_reference_rejects_unreferenced_file() {
        let problems = check_runner_reference("tests/c.test.mjs", "// just a comment\nexport const x = 1;\n");
        assert_eq!(problems.len(), 1);
        assert!(problems[0].contains("node:test"), "{problems:?}");
    }

    #[test]
    fn reachability_admits_makefile_glob_directories() {
        let makefile = "make test: node --test tests/*.test.mjs tests/native/*.test.mjs";
        assert!(check_reachability("tests/a.test.mjs", makefile, &[]).is_empty());
        assert!(check_reachability("tests/native/b.test.mjs", makefile, &[]).is_empty());
    }

    #[test]
    fn reachability_admits_standalone_file_named_in_a_workflow() {
        let workflow = s(&["node --test tests/standalone/ui_lifecycle_trace.test.mjs"]);
        assert!(check_reachability(
            "tests/standalone/ui_lifecycle_trace.test.mjs",
            "make test: node --test tests/*.test.mjs",
            &workflow
        )
        .is_empty());
    }

    #[test]
    fn reachability_rejects_standalone_file_named_only_in_makefile() {
        let problems = check_reachability(
            "tests/standalone/ui_lifecycle_trace.test.mjs",
            "node --test tests/standalone/ui_lifecycle_trace.test.mjs",
            &[],
        );
        assert_eq!(problems.len(), 1);
        assert!(problems[0].contains("workflow-only"), "{problems:?}");
    }

    #[test]
    fn reachability_rejects_unnamed_deep_file() {
        let problems = check_reachability(
            "tests/fixtures/deep/d.test.mjs",
            "make test: node --test tests/*.test.mjs",
            &[],
        );
        assert_eq!(problems.len(), 1);
        assert!(problems[0].contains("d.test.mjs"), "{problems:?}");
    }

    #[test]
    fn python_freeze_admits_debt_allowlist() {
        let problems = check_python_freeze(&s(&[
            "ci/verify_closed_vendor.py",
            "tests/test_closed_vendor_policy.py",
        ]));
        assert!(problems.is_empty(), "{problems:?}");
    }

    #[test]
    fn python_freeze_rejects_new_python() {
        let problems = check_python_freeze(&s(&["ci/verify_closed_vendor.py", "tools/new_helper.py"]));
        assert_eq!(problems.len(), 1);
        assert!(problems[0].contains("tools/new_helper.py"), "{problems:?}");
    }

    #[test]
    fn python_freeze_admits_empty_set() {
        assert!(check_python_freeze(&[]).is_empty());
    }
}

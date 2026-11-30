import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'axp-parity-make-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  copyFileSync(new URL('../Makefile', import.meta.url), join(cwd, 'Makefile'));
  const env = { ...process.env };
  for (const name of ['MAKEFLAGS', 'MFLAGS', 'MAKELEVEL', 'MAKEOVERRIDES', 'APP', 'PARITY_APP']) delete env[name];
  return { cwd, make: (...args) => spawnSync('make', args, { cwd, env, encoding: 'utf8' }) };
}

for (const app of ['counter', 'navigation']) {
  test('standalone ' + app + ' plans directory, compile, link, run', t => {
    const { make } = fixture(t);
    const run = make('-n', 'parity', 'APP=' + app);
    assert.equal(run.status, 0, run.stderr);
    const lines = run.stdout.trim().split('\n');
    assert.equal(lines[0], 'mkdir -p .build');
    assert.ok(lines[1].includes('guest/' + app + '.ll'));
    assert.ok(lines[2].includes('apps/' + app + '/smoke.c'));
    assert.equal(lines[3], '.build/parity_' + app);
  });
}

test('invalid or missing app stops before compilation', t => {
  const { make } = fixture(t);
  for (const args of [[], ['APP=other'], ['APP=counter navigation']]) {
    const run = make('-n', 'parity', ...args);
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /APP must be counter or navigation/);
    assert.doesNotMatch(run.stdout, /clang /);
  }
});

test('default goal still plans both parity runs and conformance', t => {
  const { make } = fixture(t);
  const run = make('-n');
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /\.build\/parity_counter/);
  assert.match(run.stdout, /\.build\/parity_navigation/);
  assert.match(run.stdout, /node --test/);
});

test('build directory target executes and is idempotent', t => {
  const { cwd, make } = fixture(t);
  assert.equal(existsSync(join(cwd, '.build')), false);
  for (let i = 0; i < 2; i++) {
    const run = make('.build');
    assert.equal(run.status, 0, run.stderr);
    assert.equal(existsSync(join(cwd, '.build')), true);
  }
});

test('existing parity file cannot suppress the phony target', t => {
  const { cwd, make } = fixture(t);
  copyFileSync(join(cwd, 'Makefile'), join(cwd, 'parity'));
  const run = make('-n', 'parity', 'APP=counter');
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /guest\/counter\.ll/);
  assert.match(run.stdout, /\.build\/parity_counter/);
});

test('existing build directory is reused by parity and sanitizer targets', t => {
  const { make } = fixture(t);
  assert.equal(make('.build').status, 0);
  for (const args of [['parity', 'APP=navigation'], ['asan'], ['tsan']]) {
    const run = make('-n', ...args);
    assert.equal(run.status, 0, run.stderr);
    assert.doesNotMatch(run.stdout, /mkdir -p \.build/);
    assert.match(run.stdout, /clang /);
  }
});

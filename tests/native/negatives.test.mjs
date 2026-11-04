// Runs every negative case in the contract: native cases through the real runtime,
// receipt and release cases through the real checkers. A case with no execution
// must have a written disposition, so nothing is silently skipped or promoted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { assessReceipt, parseCanonicalReceipt } from '../../lib/receipt_gate.mjs';
import { examinePlan } from '../../vendor/attoxp/atto-xp-build/lib/bundle_manifest.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const contract = read('../../contracts/m1-negatives.json');
const dispositions = read('../../contracts/mvp-negative-dispositions.json').notRunHere;
const H40 = 'a'.repeat(40), H64 = 'b'.repeat(64);

function passReceipt(overrides = {}) {
  return {
    schema: 'attolang.atto-xp.receipt/1', target: 'ios-arm64', adapter: 'uikit',
    stage: 'simulator', result: 'PASS',
    source: { repo: 'atto-xp/atto-xp-ios', head: H40, tree: H40, fixtureSha256: H64 },
    execution: { runId: 1, jobId: 1, attempt: 1, steps: ['smoke'], conclusion: 'success' },
    artifact: { sha256: H64, kind: 'simulator-session' },
    claims: { abiLinked: true, guestCompiled: true, guestExecuted: true, targetExecuted: true,
      hardwareExecuted: false, negativeTestsPassed: true },
    compiler: { backend: 'llvm', sourceCommit: H40, binarySha256: H64 },
    device: { kind: 'simulator', identifier: 'iPhone', osVersion: '18' },
    ...overrides,
  };
}
const plan = (delivery) => ({
  schema: 'attolang.atto-xp.build-plan/1', target: 'ios-arm64', abi: { major: 1, minor: 0 },
  source: { entry: 'src/counter.atto', commit: H40, tree: H40, fixtureSha256: H64 },
  compiler: { backend: 'llvm', sourceCommit: H40, binarySha256: H64 },
  delivery, permissions: { network: false, camera: false, location: false },
});
// Each attack must be rejected for its own reason, not because the fixture was wrong.
function deniedFor(receipt, reason) {
  const verdict = assessReceipt(receipt);
  assert.equal(verdict.classification, 'INVALID');
  assert.match(verdict.reason, reason);
}
test('the unattacked receipt is well-shaped, so each rejection below is meaningful', () => {
  assert.equal(assessReceipt(passReceipt()).classification, 'REVIEW_REQUIRED');
});

const scripted = {
  N020: () => assert.throws(() => parseCanonicalReceipt('{"a":1,"a":2}')),
  N021: () => deniedFor(passReceipt({
    execution: { runId: 1, jobId: 1, attempt: 1, steps: [], conclusion: 'success' } }), /steps/),
  N022: () => deniedFor(passReceipt({ adapter: 'android-view' }), /adapter/),
  N023: () => {
    const { compiler, ...forged } = passReceipt();
    deniedFor(forged, /unknown or missing fields/);
  },
  N024: () => {
    // Everything claims hardware except the device record, which still says simulator.
    const base = passReceipt();
    deniedFor(passReceipt({
      stage: 'physical-device',
      artifact: { sha256: H64, kind: 'physical-device-session' },
      claims: { ...base.claims, hardwareExecuted: true },
    }), /device stage confusion/);
  },
  N025: () => {
    const safe = { kind: 'bundled-aot', downloadedExecutableCode: false, signatureRequired: true };
    assert.equal(examinePlan(plan(safe)).classification, 'PLAN_SHAPE_VALID_UNAUTHENTICATED');
    assert.equal(examinePlan(plan({ ...safe, downloadedExecutableCode: true })).classification, 'INVALID');
  },
};

const nativeOutput = execFileSync(new URL('../../.build/negatives_native', import.meta.url).pathname, {
  encoding: 'utf8', timeout: 120000 });
const nativePassed = new Set(nativeOutput.split('\n').filter((l) => l.endsWith(' PASS')).map((l) => l.split(' ')[0]));
const results = [];

for (const { id, category, attack } of contract.cases) {
  test(`${id} ${category} ${attack}`, (t) => {
    if (dispositions[id]) {
      assert.ok(!nativePassed.has(id) && !scripted[id], `${id} executes, so remove its disposition`);
      results.push({ id, attack, status: dispositions[id].disposition, reason: dispositions[id].reason });
      t.skip(dispositions[id].disposition);
      return;
    }
    if (scripted[id]) scripted[id]();
    else assert.ok(nativePassed.has(id), `${id} did not report PASS from the native harness`);
    results.push({ id, attack, status: 'EXECUTED_DENIED' });
  });
}

test('every contract case was accounted for', () => {
  assert.equal(results.length, contract.cases.length);
  assert.equal(new Set(results.map((r) => r.id)).size, 25);
  mkdirSync(new URL('../../.build/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../../.build/negative-results.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
  const executed = results.filter((r) => r.status === 'EXECUTED_DENIED').length;
  console.log(`negatives: ${executed} executed and denied, ${results.length - executed} with a written disposition`);
});

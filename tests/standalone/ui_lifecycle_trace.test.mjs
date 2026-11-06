import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {assessNativeUiLifecycleTrace} from '../../lib/ui_lifecycle_trace.mjs';

const native=execFileSync(fileURLToPath(new URL('../../.build/ui_lifecycle_trace',import.meta.url)),
  {encoding:'utf8',timeout:20000});
const good=()=>assessNativeUiLifecycleTrace(native);
test('real vendored native app produces two identical 0→2→close replay traces',()=>{
  const result=good();
  assert.equal(result.classification,'HOST_NATIVE_C_UI_LIFECYCLE_REVIEW_REQUIRED');
  assert.equal(result.runs,2);
  assert.equal(result.events,18);
  assert.equal(result.attoCompiler,'NOT_EXECUTED');
  assert.equal(result.sourceGuest,'C_TEST_DOUBLE_ONLY');
  assert.match(result.finalTraceFingerprint,/^[0-9a-f]{16}$/);
});
const denied=(input)=>assert.throws(()=>assessNativeUiLifecycleTrace(input),TypeError);
test('removed steps, swapped order, duplicated run or fake compiler promotion rejected',()=>{
  denied(native.replace(/^HOST_TRACE.*queued_two.*\n/m,''));
  denied(native.replace('run=2|step=start','run=1|step=start'));
  denied(native.replace('step=queued_one','step=drain'));
  denied(native.replace('OFFICIAL_ATTO_COMPILER=NOT_EXECUTED',
                        'OFFICIAL_ATTO_COMPILER=PASS'));
  denied(native.replace('EVIDENCE_CLASS=HOST_C_GUEST_RUNTIME_ONLY',
                        'EVIDENCE_CLASS=COMPILED_ATTO_GUEST'));
});
test('late events cannot change state, revision, pending, view or trace',()=>{
  denied(native.replace('step=late_denied|result=CLOSED_SCENE',
                        'step=late_denied|result=QUEUED'));
  denied(native.replace('step=closed|result=OK|state=2',
                        'step=closed|result=OK|state=0'));
  denied(native.replace('step=drain_after_close|result=OK|state=2|revision=3',
                        'step=drain_after_close|result=OK|state=2|revision=1'));
  denied(native.replace('step=closed|result=OK|state=2|revision=3|pending=0',
                        'step=closed|result=OK|state=2|revision=3|pending=1'));
  denied(native.replace('step=foreign_denied|result=STALE',
                        'step=foreign_denied|result=OK'));
});
test('uncommitted enqueue never changes the wire digest',()=>{
  const m=native.match(/step=queued_one[^\n]*/);
  assert.ok(m);
  denied(native.replace(m[0],m[0].replace(/fingerprint=[a-f0-9]{16}/,
    'fingerprint=ffffffffffffffff')));
});
test('fresh scenes cannot disagree even when random capability nonces differ',()=>{
  const pos=native.lastIndexOf('run=2|step=drain|');
  assert.ok(pos>0);
  denied(native.slice(0,pos)+native.slice(pos).replace(/fingerprint=[a-f0-9]{16}/,
    'fingerprint=aaaaaaaaaaaaaaaa'));
});
test('canonical output rejects extra lines, whitespace, control and overlong input',()=>{
  denied(native+'host forged\n');
  denied('\n'+native);
  denied(native.slice(0,-1));
  denied(native.replace('|run=1|','|run=01|'));
  denied(native.replace('\n','\r\n'));
  denied(native.repeat(200));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {assessReceipt, parseCanonicalReceipt} from '../lib/receipt_gate.mjs';

const h40='a'.repeat(40),h64='b'.repeat(64);
const stages=['reference-model','abi-link','atto-guest','simulator','physical-device'];
const artifacts=['host-reference','native-library','guest-executable',
  'simulator-session','physical-device-session'];
function receipt(stage='reference-model',target='ios-arm64') {
  const index=stages.indexOf(stage);
  const r={
    schema:'attolang.atto-xp.receipt/1',
    target,adapter:target==='ios-arm64'?'uikit':'android-view',
    stage,result:'PASS',
    source:{repo:index===0?'atto-xp/atto-xp-conformance':
      target==='ios-arm64'?'atto-xp/atto-xp-ios':'atto-xp/atto-xp-android',
      head:h40,tree:h40,fixtureSha256:h64},
    execution:{runId:123,jobId:456,attempt:1,steps:['checkout','guest-execution'],
      conclusion:'success'},
    artifact:{sha256:h64,kind:artifacts[index]},
    claims:{abiLinked:index>=1,guestCompiled:index>=2,guestExecuted:index>=2,
      targetExecuted:index>=3,hardwareExecuted:index>=4,negativeTestsPassed:true},
  };
  if(index>=2)r.compiler={backend:'llvm',sourceCommit:h40,binarySha256:h64};
  if(index>=3)r.device={kind:index===3?'simulator':'physical',
    identifier:'dev-test',osVersion:'17.0'};
  return r;
}
function rejected(mutator,stage='reference-model',target='ios-arm64') {
  const r=receipt(stage,target);
  mutator(r);
  assert.equal(assessReceipt(r).classification,'INVALID');
}

test('all target/stage combinations remain non-promoting without authenticated receipts',()=>{
  for(const target of ['ios-arm64','android-arm64'])
    for(const stage of stages) {
      const r=receipt(stage,target);
      assert.equal(assessReceipt(r).classification,'REVIEW_REQUIRED');
      assert.equal(assessReceipt(parseCanonicalReceipt(JSON.stringify(r))).classification,
        'REVIEW_REQUIRED');
    }
});

test('embedded newlines, NUL and terminal escape text cannot masquerade as job steps',()=>{
  for(const unsafe of ['checkout\nPASS','checkout\rFAIL','check\u0000out',
    '\u001b[32mPASS','bad\u007fname','bad\u0085name']) {
    rejected(r=>r.execution.steps[0]=unsafe);
  }
});

test('direction-override and isolate characters cannot spoof readable step order',()=>{
  for(const unsafe of ['pre\u202Eexe','pre\u202Aexe','pre\u2066exe','pre\u2069exe']) {
    rejected(r=>r.execution.steps[0]=unsafe);
    rejected(r=>r.device.identifier=unsafe,'simulator');
    rejected(r=>r.device.osVersion=unsafe,'physical-device');
  }
});

test('printed international device names are allowed while control code points are not',()=>{
  const r=receipt('simulator');
  r.device.identifier='Téléphone 12';
  assert.equal(assessReceipt(r).classification,'REVIEW_REQUIRED');
  r.device.identifier='hello\nworld';
  assert.equal(assessReceipt(r).classification,'INVALID');
});

test('length and bounded step-name limits apply to all evidence stages',()=>{
  for(const stage of stages) {
    rejected(r=>r.execution.steps[0]='x'.repeat(129),stage);
    rejected(r=>r.execution.steps=[''],stage);
    rejected(r=>r.execution.steps=Array.from({length:81},(_,i)=>'step-'+i),stage);
  }
});

test('substitution of artifact kind or source cannot upgrade evidence class',()=>{
  for(const stage of stages.slice(1)) {
    rejected(r=>r.artifact.kind='host-reference',stage);
    rejected(r=>r.source.repo='atto-xp/atto-xp-conformance',stage);
  }
  rejected(r=>r.compiler.backend='forge','atto-guest');
  rejected(r=>r.claims.hardwareExecuted=true,'simulator');
});

test('accessors never execute, including nested proof and device fields',()=>{
  for(const stage of ['reference-model','atto-guest','simulator']) {
    const paths=[
      r=>r.execution,r=>r.source,r=>r.artifact,
      ...(stage==='simulator'?[r=>r.device]:[]),
      ...(stage==='atto-guest'?[r=>r.compiler]:[]),
    ];
    for(const select of paths) {
      const r=receipt(stage);let calls=0;
      Object.defineProperty(select(r),'sha256',{
        enumerable:true,configurable:true,get(){calls++;throw Error('exfiltration');}
      });
      assert.equal(assessReceipt(r).classification,'INVALID');
      assert.equal(calls,0);
    }
  }
});

test('canonical receipt parser rejects duplicate fields and oversized untrusted bytes',()=>{
  const raw=JSON.stringify(receipt());
  assert.deepEqual(parseCanonicalReceipt(raw),receipt());
  for(const bad of [
    raw.replace('"runId":123','"runId":123,"runId":999'),
    raw.replace('"jobId":456','"jobId":456,"jobId":456'),
    raw+'\n',
    ' '.repeat(16385),
    raw.replace('"attempt":1','"attempt":1e0'),
  ])assert.throws(()=>parseCanonicalReceipt(bad));
});

test('status-only receipts do not become PASS when fabricated job evidence is attached',()=>{
  for(const result of ['FAIL','NOT_EXECUTED','INFRA_FAILED','UNSUPPORTED']) {
    const minimal={schema:'attolang.atto-xp.receipt/1',target:'ios-arm64',
      adapter:'uikit',stage:'atto-guest',result};
    assert.equal(assessReceipt(minimal).classification,'NOT_PROMOTED');
    const forged={...minimal,source:receipt('atto-guest').source,
      execution:receipt('atto-guest').execution};
    assert.equal(assessReceipt(forged).classification,'INVALID');
  }
});

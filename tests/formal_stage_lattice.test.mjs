// Finite-state evidence lattice checked against the REAL receipt verifier.
// This is host-side shape/refinement evidence; it cannot authenticate a run.
import test from 'node:test';
import assert from 'node:assert/strict';
import {assessReceipt} from '../lib/receipt_gate.mjs';

const stages = ['reference-model','abi-link','atto-guest','simulator','physical-device'];
const artifactKinds = ['host-reference','native-library','guest-executable',
  'simulator-session','physical-device-session'];
const targets = [
  {target:'ios-arm64',adapter:'uikit',repo:'atto-xp/atto-xp-ios'},
  {target:'android-arm64',adapter:'android-view',repo:'atto-xp/atto-xp-android'}
];
const sha40 = 'a'.repeat(40), sha64 = 'b'.repeat(64);
const rights = ['abiLinked','guestCompiled','guestExecuted','targetExecuted','hardwareExecuted'];

function expected_bits(level) {
  return [level >= 1, level >= 2, level >= 2, level >= 3, level >= 4];
}
function candidate(platform, level, mask) {
  const receipt = {
    schema:'attolang.atto-xp.receipt/1',
    target:platform.target,adapter:platform.adapter,stage:stages[level],result:'PASS',
    source:{repo:platform.repo,head:sha40,tree:sha40,fixtureSha256:sha64},
    execution:{runId:1,jobId:1,attempt:1,steps:['checkout','execute'],
      conclusion:'success'},
    artifact:{sha256:sha64,kind:artifactKinds[level]},
    claims:{negativeTestsPassed:true}
  };
  for(let i=0;i<rights.length;i++) receipt.claims[rights[i]]=Boolean(mask & (1 << i));
  if(level>=2) receipt.compiler={backend:'llvm',sourceCommit:sha40,binarySha256:sha64};
  if(level>=3) receipt.device={kind:level===3?'simulator':'physical',
    identifier:'device-id',osVersion:'1'};
  return receipt;
}

test('all 320 target/stage/claim combinations are fail-closed and non-promoting', () => {
  let checked = 0, structurallyAdmitted = 0, rejected = 0;
  for(const platform of targets) for(let level=0;level<stages.length;level++) {
    const expected = expected_bits(level);
    for(let mask=0;mask<32;mask++) {
      const receipt = candidate(platform,level,mask);
      const match = expected.every((bit,i)=>bit===Boolean(mask & (1<<i)));
      const classification = assessReceipt(receipt).classification;
      assert.equal(classification,match?'REVIEW_REQUIRED':'INVALID');
      assert.notEqual(classification,'PASS');
      structurallyAdmitted += Number(match);
      rejected += Number(!match);
      checked++;
    }
  }
  assert.equal(checked,320);
  assert.equal(structurallyAdmitted,10);
  assert.equal(rejected,310);
});

test('evidence-stage edits alone cannot promote a host reference into a guest or device', () => {
  for(const platform of targets) for(let source=0;source<stages.length;source++) {
    const validMask=expected_bits(source).reduce((mask,bit,i)=>mask|(bit?1<<i:0),0);
    const original=candidate(platform,source,validMask);
    for(let destination=0;destination<stages.length;destination++) {
      const modified=structuredClone(original);
      modified.stage=stages[destination];
      assert.equal(assessReceipt(modified).classification,
        source===destination?'REVIEW_REQUIRED':'INVALID');
    }
  }
});

test('non-pass outcomes never promote at any target or evidence level',()=>{
  let checked=0;
  for(const platform of targets) for(const stage of stages)
    for(const result of ['FAIL','UNSUPPORTED','NOT_EXECUTED','INFRA_FAILED']){
      const receipt={schema:'attolang.atto-xp.receipt/1',target:platform.target,
        adapter:platform.adapter,stage,result};
      assert.equal(assessReceipt(receipt).classification,'NOT_PROMOTED');
      checked++;
    }
  assert.equal(checked,40);
});

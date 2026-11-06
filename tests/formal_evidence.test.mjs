import test from 'node:test';
import assert from 'node:assert/strict';
import {checkObservedEvidence} from '../lib/formal_evidence.mjs';

const head='a'.repeat(40), digest='b'.repeat(64);
function fixture(){
  const receipt={
    schema:'attolang.atto-xp.receipt/1',target:'ios-arm64',adapter:'uikit',
    stage:'reference-model',result:'PASS',
    source:{repo:'atto-xp/atto-xp-ios',head,tree:head,fixtureSha256:digest},
    execution:{runId:41,jobId:19,attempt:1,steps:['checkout','proof'],
      conclusion:'success'},
    artifact:{sha256:digest,kind:'host-reference'},
    claims:{abiLinked:false,guestCompiled:false,guestExecuted:false,
      targetExecuted:false,hardwareExecuted:false,negativeTestsPassed:true}
  };
  const observed={head,runId:41,jobId:19,attempt:1,steps:['checkout','proof'],
    conclusion:'success'};
  return {receipt,observed};
}

test('even matching observation remains REVIEW_REQUIRED, not authenticated',()=>{
  assert.equal(checkObservedEvidence(...Object.values(fixture())).classification,'REVIEW_REQUIRED');
});

test('bounded evidence mismatches always fail closed',()=>{
  let exercised=0;
  const overrides=[
    ['head','f'.repeat(40)],['runId',40],['jobId',20],
    ['attempt',2],['conclusion','failure'],['steps',['checkout','skipped']],
    ['steps',[]],['head','bad'],['jobId',0]
  ];
  for(const [key,value] of overrides){
    const {receipt,observed}=fixture();
    observed[key]=value;
    assert.equal(checkObservedEvidence(receipt,observed).classification,'INVALID');
    exercised++;
  }
  const {receipt,observed}=fixture();
  observed.extra='forged';
  assert.equal(checkObservedEvidence(receipt,observed).classification,'INVALID');
  assert.equal(exercised,9);
});

test('unexecuted and upgraded stage claims cannot be laundered by observations',()=>{
  for(const stage of ['abi-link','atto-guest','simulator','physical-device']){
    const {receipt,observed}=fixture();
    receipt.stage=stage;
    assert.equal(checkObservedEvidence(receipt,observed).classification,'NOT_PROMOTED');
  }
  const {receipt,observed}=fixture();
  receipt.execution.steps=[];
  assert.equal(checkObservedEvidence(receipt,observed).classification,'NOT_PROMOTED');
});

test('hostile getters and trap objects cannot execute during observation comparison',()=>{
  const {receipt,observed}=fixture();
  let invoked=0;
  Object.defineProperty(observed.steps,0,{
    configurable:true, enumerable:true,
    get(){invoked++; return 'checkout';}
  });
  assert.equal(checkObservedEvidence(receipt,observed).classification,'INVALID');
  assert.equal(invoked,0);
  const trapped=new Proxy(fixture().observed,{getPrototypeOf(){throw new Error('trap');}});
  assert.equal(checkObservedEvidence(receipt,trapped).classification,'INVALID');
});

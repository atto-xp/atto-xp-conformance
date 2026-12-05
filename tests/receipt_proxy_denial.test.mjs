import test from 'node:test';
import assert from 'node:assert/strict';
import {assessReceipt} from '../lib/receipt_gate.mjs';

const h40='a'.repeat(40),h64='b'.repeat(64);
function valid(stage='reference-model'){
  const index=['reference-model','abi-link','atto-guest','simulator','physical-device'].indexOf(stage);
  const r={
    schema:'attolang.atto-xp.receipt/1',target:'ios-arm64',adapter:'uikit',
    stage,result:'PASS',
    source:{repo:'atto-xp/atto-xp-ios',head:h40,tree:h40,fixtureSha256:h64},
    execution:{runId:10,jobId:20,attempt:1,steps:['checkout','run'],conclusion:'success'},
    artifact:{sha256:h64,kind:['host-reference','native-library','guest-executable',
      'simulator-session','physical-device-session'][index]},
    claims:{abiLinked:index>=1,guestCompiled:index>=2,guestExecuted:index>=2,
      targetExecuted:index>=3,hardwareExecuted:index>=4,negativeTestsPassed:true}
  };
  if(index>=2)r.compiler={backend:'llvm',sourceCommit:h40,binarySha256:h64};
  if(index>=3)r.device={kind:index===3?'simulator':'physical',
    identifier:'verified-sim',osVersion:'1'};
  return r;
}
function hostile(value,called){
  return new Proxy(value,{
    getPrototypeOf(){called.push('prototype');throw Error('prototype trap');},
    getOwnPropertyDescriptor(){called.push('descriptor');throw Error('descriptor trap');},
    ownKeys(){called.push('keys');throw Error('ownKeys trap');},
    get(){called.push('get');throw Error('get trap');}
  });
}
test('root receipt Proxy denied without any discriminator-descriptor trap',()=>{
  const calls=[];
  assert.equal(assessReceipt(hostile(valid(),calls)).classification,'INVALID');
  assert.deepEqual(calls,[]);
});
test('each nested object Proxy denied without executing reflection traps',()=>{
  for(const stage of ['reference-model','atto-guest','simulator']){
    for(const field of ['source','execution','artifact','claims',
      ...(stage==='atto-guest'?['compiler']:[]),
      ...(stage==='simulator'?['compiler','device']:[])]){
      const r=valid(stage),calls=[];
      r[field]=hostile(r[field],calls);
      assert.equal(assessReceipt(r).classification,'INVALID',field);
      assert.deepEqual(calls,[],field);
    }
  }
});
test('proxied steps array rejected before prototype/length/descriptor access',()=>{
  const r=valid(),calls=[];
  r.execution.steps=hostile(r.execution.steps,calls);
  assert.equal(assessReceipt(r).classification,'INVALID');
  assert.deepEqual(calls,[]);
});
test('revoked root, nested object and step-array proxies fail closed',()=>{
  for(const where of ['root','source','steps']){
    const r=valid(),x=Proxy.revocable(
      where==='root'?r:where==='source'?r.source:r.execution.steps,{});
    x.revoke();
    if(where==='source')r.source=x.proxy;
    if(where==='steps')r.execution.steps=x.proxy;
    assert.equal(assessReceipt(where==='root'?x.proxy:r).classification,
      'INVALID',where);
  }
});
test('symbol-key extras on receipt, records, and steps are not accepted',()=>{
  for(const field of ['root','source','execution','artifact','claims','steps']){
    const r=valid(),o=field==='root'?r:field==='steps'?r.execution.steps:r[field];
    Object.defineProperty(o,Symbol('hidden'),{value:1,enumerable:false});
    assert.equal(assessReceipt(r).classification,'INVALID',field);
  }
});
test('host reference stays REVIEW_REQUIRED rather than authenticated PASS',()=>{
  for(const stage of ['reference-model','abi-link','atto-guest','simulator','physical-device'])
    assert.equal(assessReceipt(valid(stage)).classification,'REVIEW_REQUIRED',stage);
});

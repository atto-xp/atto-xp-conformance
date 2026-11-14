import test from 'node:test';
import assert from 'node:assert/strict';
import {admitQueuedEvent} from '../lib/event_admission.mjs';
const scene=()=>({app:1,scene:2,owner:3,generation:4,revision:0,
  alive:true,committing:false});
const event=()=>({app:1,scene:2,owner:3,generation:4,revision:0,
  uiThread:true,actorCapability:true});
test('event reference admits only a matching live host-owned revision',()=>{
  assert.equal(admitQueuedEvent(scene(),event()),'PREFLIGHT_ONLY');
  for(const [key,value,status] of [
    ['app',9,'STALE_OR_WRONG_OWNER'],
    ['scene',9,'STALE_OR_WRONG_OWNER'],
    ['owner',9,'STALE_OR_WRONG_OWNER'],
    ['generation',9,'STALE_OR_WRONG_OWNER'],
    ['revision',1,'REVISION'],
    ['uiThread',false,'WRONG_UI_THREAD'],
    ['actorCapability',false,'PERMISSION_DENIED']]) {
    assert.equal(admitQueuedEvent(scene(),{...event(),[key]:value}),status);
  }
  assert.equal(admitQueuedEvent({...scene(),alive:false},event()),
    'STALE_OR_WRONG_OWNER');
  assert.equal(admitQueuedEvent({...scene(),committing:true},event()),'REENTRANT');
});
test('event reference refuses accessors, spoofed fields and fractional ids',()=>{
  let called=0;
  const attack=event();
  Object.defineProperty(attack,'actorCapability',{enumerable:true,get(){
    called++;throw Error('attacker getter');
  }});
  assert.equal(admitQueuedEvent(scene(),attack),'INVALID');
  assert.equal(called,0);
  assert.equal(admitQueuedEvent(scene(),{...event(),extra:true}),'INVALID');
  assert.equal(admitQueuedEvent(scene(),{...event(),scene:1.5}),'INVALID');
  const withSymbol=event();withSymbol[Symbol('hidden')]=true;
  assert.equal(admitQueuedEvent(scene(),withSymbol),'INVALID');
});

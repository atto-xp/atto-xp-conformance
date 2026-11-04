import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {evaluateCounterWire,encodeDeclaredOps} from '../lib/counter_wire_contract.mjs';
const data=JSON.parse(readFileSync(new URL('../contracts/counter-wire-v1.json',import.meta.url),'utf8'));
test('versioned native wire contract has explicit bounded schema',()=>{
 assert.equal(data.schema,'attolang.attoxp.counter-wire/1');
 assert.equal(data.widthBytes,5);
 assert.equal(data.maxOperations,256);
 assert.equal(data.counterMin,-1000000);
 assert.equal(data.counterMax,1000000);
 const ids=new Set(data.cases.map(c=>c.id));
 assert.equal(ids.size,data.cases.length);
 assert.ok(data.cases.length>=8);
});
for(const scenario of data.cases){
 test('independent native wire oracle: '+scenario.id,()=>{
   const bytes=encodeDeclaredOps(scenario.ops);
   if(Object.hasOwn(scenario,'expected')){
     assert.equal(evaluateCounterWire(bytes),scenario.expected);
   } else {
     assert.throws(()=>evaluateCounterWire(bytes),
       e=>e.message.includes(scenario.error));
   }
 });
}
test('exact 42 bytes and truncated/oversized wire must reject',()=>{
 assert.deepEqual([...encodeDeclaredOps([[1,40],[1,2]])],
   [1,40,0,0,0,1,2,0,0,0]);
 for(const bytes of [new Uint8Array(0),new Uint8Array(6),
   new Uint8Array(1285)]){
   assert.throws(()=>evaluateCounterWire(bytes),/wire shape/);
 }
});

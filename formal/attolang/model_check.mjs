// Finite evidence-stage promotion model; no actual compiler/host execution.
import assert from 'node:assert/strict';
const init={linked:false,compiled:false,steps:0,exact:false,reviewed:false,promoted:false};
const actions=['link','compile','run','pin','review','promote'];
const key=s=>JSON.stringify(s);
function step(s,a){
 if(a==='link')return {...s,linked:true};
 if(a==='compile'&&s.linked)return {...s,compiled:true};
 if(a==='run'&&s.compiled&&s.steps<2)return {...s,steps:s.steps+1};
 if(a==='pin')return {...s,exact:true};
 if(a==='review')return {...s,reviewed:true};
 if(a==='promote'&&s.compiled&&s.steps>0&&s.exact&&s.reviewed)
   return {...s,promoted:true};
 return s;
}
const valid=s=>!s.promoted||(s.compiled&&s.linked&&s.steps>0&&s.exact&&s.reviewed);
function verify(next){
 const seen=new Map([[key(init),init]]),q=[init];
 for(let i=0;i<q.length;i++)for(const a of actions){
  const s=q[i],n=next(s,a);
  assert.ok(valid(n),`unsafe ${a}: ${key(n)}`);
  if(!seen.has(key(n))){assert.ok(seen.size<128,'state bound');seen.set(key(n),n);q.push(n);}
 }
 return [...seen.values()];
}
const states=verify(step);
assert.ok(states.length>=10&&states.some(s=>s.promoted));
assert.ok(states.some(s=>s.compiled&&s.steps===0&&!s.promoted));
assert.throws(()=>verify((s,a)=>a==='promote'?{...s,promoted:true}:step(s,a)),/unsafe/);
console.log(`model=attoxp_evidence_gate states=${states.length} negative_controls=1 status=PASS scope=abstract`);

// Bounded abstract state-space check for two admitted old-origin callbacks.
// No claim of native synchronization, scheduler fairness, or implementation refinement.
import test from 'node:test';
function checkCallbackOrigins() {
  // Serialized finite transition abstraction, not a C memory-model proof.
  const start={life:0,epoch:1,phase:[0,0],queue:0,accepted:0,settled:0,delivered:0,dropped:0,droppedAfterReuse:0};
  // life: 0 open; 1 closed; 2 detached; 3 destroyed; 4 successor open
  // phase: 0 unused; 1 reserved; 2 post invoked; 3 returned
  const actions=['reserve0','reserve1','post0','post1','return0','return1','deliver0','deliver1','close','detach','destroy','reuse'];
  function step(s,a,mutant) {
    let n={...s,phase:[...s.phase]};
    if(a==='close'){if(s.life!==0)return null;n.life=1;return n}
    if(a==='detach'){if(s.life!==1)return null;n.life=2;return n}
    if(a==='destroy'){
      if(s.life!==2&&!(mutant==='no-detach'&&s.life===1))return null;
      if(s.phase.some(p=>p===1||p===2)&&mutant!=='no-quiescence')return null;
      n.life=3;return n;
    }
    if(a==='reuse'){if(s.life!==3)return null;n.life=4;n.epoch=2;return n}
    let i=Number(a.slice(-1)),p=s.phase[i],bit=1<<i;
    if(a.startsWith('reserve')){
      if(p!==0||!(s.life===0||(mutant==='late-reserve'&&s.life===1)))return null;
      n.phase[i]=1;n.accepted++;return n;
    }
    if(a.startsWith('post')){
      if(p!==1)return null;
      n.phase[i]=2;n.queue|=bit;return n;
    }
    if(a.startsWith('return')){
      if(p!==2)return null;
      n.phase[i]=3;n.settled++;return n;
    }
    if(a.startsWith('deliver')){
      if(!(s.queue&bit))return null;
      n.queue&=~bit;
      if((s.life===0||s.life===4)&&(s.epoch===1||mutant==='no-origin'))n.delivered++;
      else {n.dropped++; if(s.life===4)n.droppedAfterReuse++;}
      return n;
    }
    return null;
  }
  function explore(mutant=''){
    const q=[{s:start,t:[]}],seen=new Set([JSON.stringify(start)]);
    let edges=0,witness=false;
    for(let j=0;j<q.length;j++){
      const {s,t}=q[j];
      if(s.life===4&&s.droppedAfterReuse>=1&&s.accepted===2&&s.settled===2&&s.delivered>=1)witness=true;
      for(const a of actions){
        const n=step(s,a,mutant);if(!n)continue;edges++;
        let error=null;
        const active=n.phase.filter(p=>p===1||p===2).length;
        if(n.accepted-n.settled!==active)error='reservation conservation';
        if(a==='destroy'&&s.life!==2)error='detach precedes destroy';
        if(n.life>=3&&active)error='quiescence precedes destroy';
        if(a.startsWith('reserve')&&s.life!==0)error='close fences admission';
        if(n.delivered>s.delivered&&(s.epoch!==1||s.life!==0))error='origin and live scene required';
        if(n.delivered+n.dropped>n.accepted)error='exactly-once dispatch accounting';
        if(error)return {error,trace:[...t,a]};
        const key=JSON.stringify(n);
        if(!seen.has(key)){seen.add(key);q.push({s:n,t:[...t,a]})}
      }
    }
    return {states:seen.size,transitions:edges,witness};
  }
  const baseline=explore();
  if(baseline.error||!baseline.witness)throw Error(JSON.stringify(baseline));
  const mutants={};
  for(const [name,error] of [['no-detach','detach precedes destroy'],['no-quiescence','quiescence precedes destroy'],['late-reserve','close fences admission'],['no-origin','origin and live scene required']]){
    const r=explore(name);if(r.error!==error)throw Error('mutation not killed: '+name);mutants[name]=r;
  }
  return {baseline,mutants};
}
test('two callbacks: detach, quiescence, retirement and origin fencing',()=>{console.log(JSON.stringify(checkCallbackOrigins()));});

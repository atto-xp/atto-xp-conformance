// Finite-state reference; run with node. Not a production implementation proof.
function verifyMobileLifecycle() {
  // Exhaustive finite-state host reference. No implementation or device refinement claim.
  const initial = {registered:1,open:1,grant:1,epoch:0,ticket:-1,phase:0,admitted:0,settled:0,published:0,destroyed:0};
  const actions = ['submit','start','finish','revoke','grant','close','detach','destroy'];
  const cap = 2;
  function step(s,a,mutant) {
    const n={...s};
    if(s.destroyed && a!=='finish') return null;
    switch(a) {
      case 'submit':
        if(!s.registered||!s.open||!s.grant||s.phase||s.admitted===cap) return null;
        n.ticket=s.epoch;n.phase=1;n.admitted++;break;
      case 'start':
        if(s.phase!==1) return null;
        n.phase=2;break;
      case 'finish':
        if(s.phase!==2) return null;
        n.phase=0;n.settled++;
        if(s.open&&(s.grant||mutant==='ignore-grant')&&(s.ticket===s.epoch||mutant==='ignore-epoch'))n.published++;
        n.ticket=-1;break;
      case 'revoke':
        if(!s.grant||!s.open) return null;
        n.grant=0;break;
      case 'grant':
        if(s.grant||!s.open||s.epoch===cap) return null;
        n.grant=1;n.epoch++;break;
      case 'close':
        if(!s.open) return null;
        n.open=0;n.grant=0;break;
      case 'detach':
        if(!s.registered) return null;
        n.registered=0;break;
      case 'destroy':
        if(s.open||s.registered||(s.phase&&mutant!=='early-destroy')) return null;
        n.destroyed=1;break;
    }
    return n;
  }
  function violation(s,a,n) {
    if(n.admitted-n.settled!==Number(n.phase!==0)||n.settled>n.admitted||n.published>n.settled)return 'conservation';
    if(n.destroyed&&(n.registered||n.open||n.phase))return 'destroy-before-quiescence';
    if(n.published>s.published&&(a!=='finish'||s.destroyed||!s.open||!s.grant||s.ticket!==s.epoch))return 'stale-publication';
    if(s.destroyed&&JSON.stringify(s)!==JSON.stringify(n))return 'post-destroy-effect';
    return null;
  }
  function explore(mutant) {
    const queue=[{s:initial,trace:[]}], seen=new Set([JSON.stringify(initial)]);
    let transitions=0;
    let complete=false;
    for(let i=0;i<queue.length;i++){
      const {s,trace}=queue[i];
      if(s.destroyed&&s.admitted===2&&s.published===2)complete=true;
      for(const a of actions){
        const n=step(s,a,mutant);if(!n)continue;
        transitions++;
        const v=violation(s,a,n);
        if(v)return {violation:v,trace:[...trace,a]};
        const key=JSON.stringify(n);
        if(!seen.has(key)){seen.add(key);queue.push({s:n,trace:[...trace,a]});}
      }
    }
    return {states:seen.size,transitions,complete};
  }
  const baseline=explore('');
  if(baseline.violation||!baseline.complete)throw Error(JSON.stringify(baseline));
  const controls={};
  for(const [m,want] of [['ignore-grant','stale-publication'],['ignore-epoch','stale-publication'],['early-destroy','destroy-before-quiescence']]){
    const r=explore(m);
    if(r.violation!==want)throw Error('mutation survived: '+m);
    controls[m]=r;
  }
  return {baseline,controls};
}
console.log(JSON.stringify(verifyMobileLifecycle()));

import test from 'node:test';
import assert from 'node:assert/strict';
import {assessSourceProvenance,verifyGithubObservation}
  from '../lib/github_api_verifier.mjs';

const head='a'.repeat(40),tree='b'.repeat(40),digest='c'.repeat(64);
const token='not-a-real-GitHub-token-for-local-tests';
function fixture(){
  const receipt={
    schema:'attolang.atto-xp.receipt/1',target:'ios-arm64',adapter:'uikit',
    stage:'reference-model',result:'PASS',
    source:{repo:'atto-xp/atto-xp-ios',head,tree,fixtureSha256:digest},
    execution:{runId:101,jobId:202,attempt:1,
      steps:['checkout','execute'],conclusion:'success'},
    artifact:{kind:'host-reference',sha256:digest},
    claims:{abiLinked:false,guestCompiled:false,guestExecuted:false,
      targetExecuted:false,hardwareExecuted:false,negativeTestsPassed:true}
  };
  const run={id:101,head_sha:head,run_attempt:1,status:'completed',
    conclusion:'success',head_repository:{full_name:'atto-xp/atto-xp-ios'}};
  const commit={sha:head,tree:{sha:tree}};
  const jobs={total_count:1,jobs:[{
    id:202,run_id:101,run_attempt:1,head_sha:head,status:'completed',
    conclusion:'success',runner_id:1000000792,
    runner_name:'GitHub Actions 1000000792',steps:[
      {number:1,name:'checkout',status:'completed',conclusion:'success'},
      {number:2,name:'execute',status:'completed',conclusion:'success'}
    ]
  }]};
  const provenance={schema:'attolang.atto-xp.guest-provenance/2',
    app:'demo',compilerBackend:'llvm',compilerSourceCommit:head,
    compilerBinarySha256:digest,sourceHashFormat:'atto-xp-source-set-v2',
    sourceSha256:digest,irSha256:digest};
  const calls=[];
  const request=async (url,options)=>{
    assert.ok(url.startsWith('https://api.github.com/repos/atto-xp/atto-xp-ios/'));
    assert.equal(options.headers.Authorization,'Bearer '+token);
    calls.push(url);
    if(url.endsWith('/actions/runs/101')) return {ok:true,json:async()=>run};
    if(url.endsWith('/git/commits/'+head)) return {ok:true,json:async()=>commit};
    if(url.endsWith('/jobs?per_page=100&page=1')) return {ok:true,json:async()=>jobs};
    return {ok:false};
  };
  return {receipt,run,commit,jobs,provenance,request,calls};
}
function verify(x){
  return verifyGithubObservation({receipt:x.receipt,provenance:x.provenance,
    token,request:x.request});
}
test('read-only GitHub run, source-tree and every job step must match',async()=>{
  const f=fixture();
  assert.equal((await verify(f)).classification,'REVIEW_REQUIRED');
  assert.equal(f.calls.length,3);
  assert.ok(f.calls.every(u=>u.startsWith('https://api.github.com/')));
});

test('mismatched run identity and job execution always fail closed',async()=>{
  for(const change of [
    f=>{f.run.head_sha='d'.repeat(40);},
    f=>{f.run.run_attempt=2;},
    f=>{f.run.conclusion='failure';},
    f=>{f.run.status='in_progress';},
    f=>{f.run.head_repository.full_name='attacker/fork';},
    f=>{f.commit.tree.sha='e'.repeat(40);},
    f=>{f.jobs.total_count=101;},
    f=>{f.jobs.total_count=0;f.jobs.jobs=[];},
    f=>{f.jobs.jobs[0].head_sha='f'.repeat(40);},
    f=>{f.jobs.jobs[0].conclusion='failure';},
    // Positive-looking steps without a real runner must never count as proof.
    f=>{f.jobs.jobs[0].runner_id=0;},
    f=>{f.jobs.jobs[0].runner_id=null;},
    f=>{delete f.jobs.jobs[0].runner_id;},
    f=>{f.jobs.jobs[0].runner_id=-1;},
    f=>{f.jobs.jobs[0].runner_id=1.5;},
    f=>{f.jobs.jobs[0].runner_id='1000000792';},
    f=>{f.jobs.jobs[0].runner_id=Number.MAX_SAFE_INTEGER+1;},
    f=>{f.jobs.jobs[0].runner_name='';},
    f=>{f.jobs.jobs[0].runner_name='   ';},
    f=>{f.jobs.jobs[0].runner_name=null;},
    f=>{delete f.jobs.jobs[0].runner_name;},
    f=>{f.jobs.jobs[0].steps=null;},
    f=>{f.jobs.jobs[0].steps[0].conclusion='skipped';},
    f=>{f.jobs.jobs[0].steps[0].number=7;},
    f=>{f.jobs.jobs[0].steps[1].name='checkout';},
    f=>{f.jobs.jobs[0].steps=[];}
  ]){
    const f=fixture();
    change(f);
    assert.equal((await verify(f)).classification,'INVALID');
  }
});
test('missing credential or API failure never counts as execution proof',async()=>{
  const f=fixture();
  assert.equal((await verifyGithubObservation({receipt:f.receipt,
    token:'',request:f.request})).classification,'NOT_PROMOTED');
  assert.equal(f.calls.length,0);
  assert.equal((await verifyGithubObservation({receipt:f.receipt,
    token,request:async()=>({ok:false})})).classification,'INFRA_FAILED');
});
test('provenance /1 downgrade denied; /2 cannot be auto promoted',async()=>{
  const f=fixture();
  assert.equal(assessSourceProvenance(f.provenance).classification,'REVIEW_REQUIRED');
  f.receipt.stage='atto-guest';
  f.receipt.artifact.kind='guest-executable';
  Object.assign(f.receipt.claims,{abiLinked:true,guestCompiled:true,guestExecuted:true});
  f.receipt.compiler={backend:'llvm',sourceCommit:head,binarySha256:digest};
  assert.equal((await verify(f)).classification,'REVIEW_REQUIRED');
  f.provenance.schema='attolang.atto-xp.guest-provenance/1';
  assert.equal((await verify(f)).classification,'NOT_PROMOTED');
  f.provenance.schema='attolang.atto-xp.guest-provenance/2';
  f.provenance.sourceHashFormat='raw-concatenation';
  assert.equal((await verify(f)).classification,'NOT_PROMOTED');
  f.provenance.sourceHashFormat='atto-xp-source-set-v2';
  f.provenance.extra='forged';
  assert.equal((await verify(f)).classification,'NOT_PROMOTED');
});

test('zero-runner jobs are classified as admission failures, not executed test failures',async()=>{
  for(const mutate of [
    f=>{f.jobs.jobs[0].runner_id=0;f.jobs.jobs[0].steps=[];},
    f=>{f.jobs.jobs[0].runner_id=null;},
    f=>{f.jobs.jobs[0].steps=null;},
    f=>{f.jobs.jobs[0].steps=[];}
  ]){
    const f=fixture();
    mutate(f);
    const result=await verify(f);
    assert.equal(result.classification,'INVALID');
    assert.match(result.reason,/RUNNER_ADMISSION_FAILED/);
  }
});
test('guest compiler identity must match independently supplied provenance',async()=>{
  for(const mutate of [
    f=>{f.provenance.compilerSourceCommit='d'.repeat(40);},
    f=>{f.provenance.compilerBinarySha256='e'.repeat(64);}
  ]){
    const f=fixture();
    f.receipt.stage='atto-guest';
    f.receipt.artifact.kind='guest-executable';
    Object.assign(f.receipt.claims,{abiLinked:true,guestCompiled:true,guestExecuted:true});
    f.receipt.compiler={backend:'llvm',sourceCommit:head,binarySha256:digest};
    mutate(f);
    const result=await verify(f);
    assert.equal(result.classification,'NOT_PROMOTED');
    assert.match(result.reason,/compiler identity disagrees/);
    assert.equal(f.calls.length,0,'must reject before GitHub API access');
  }
  const f=fixture();
  f.receipt.stage='atto-guest';
  f.receipt.artifact.kind='guest-executable';
  Object.assign(f.receipt.claims,{abiLinked:true,guestCompiled:true,guestExecuted:true});
  f.receipt.compiler={backend:'llvm',sourceCommit:head,binarySha256:digest};
  assert.equal((await verify(f)).classification,'REVIEW_REQUIRED');
});


test('receipt proxies are rejected before get/getPrototypeOf traps execute',async()=>{
  for(const key of ['root','source','execution','artifact','claims','steps',
                     'source-head','nested-claim']){
    const f=fixture();
    let traps=0;
    const trap={
      get(){traps++;throw Error('proxy get must not run');},
      getPrototypeOf(){traps++;throw Error('proxy prototype must not run');},
      ownKeys(){traps++;throw Error('proxy keys must not run');}
    };
    if(key==='root') f.receipt=new Proxy(f.receipt,trap);
    else if(key==='steps') f.receipt.execution.steps=new Proxy(
      f.receipt.execution.steps,trap);
    else if(key==='source-head') f.receipt.source.head=new Proxy({},trap);
    else if(key==='nested-claim') f.receipt.claims.abiLinked=new Proxy({},trap);
    else f.receipt[key]=new Proxy(f.receipt[key],trap);
    const result=await verify(f);
    assert.equal(result.classification,'INVALID',key);
    assert.match(result.reason,/Proxy-backed/);
    assert.equal(traps,0,'untrusted proxy traps executed: '+key);
    assert.equal(f.calls.length,0,'API was called on proxy input: '+key);
  }
});

test('self-referential or oversized receipt graphs are rejected without API access',async()=>{
  const cyclic=fixture();
  cyclic.receipt.source.head=cyclic.receipt;
  assert.equal((await verify(cyclic)).classification,'INVALID');
  assert.equal(cyclic.calls.length,0);
  const excessive=fixture();
  const extra={};
  for(let i=0;i<150;i++) extra['p'+i]=i;
  excessive.receipt.source.head=extra;
  assert.equal((await verify(excessive)).classification,'INVALID');
  assert.equal(excessive.calls.length,0);
});

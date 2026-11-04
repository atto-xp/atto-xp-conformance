import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assessReceipt} from '../lib/receipt_gate.mjs';
const manifest=JSON.parse(readFileSync(new URL('../contracts/m1-negatives.json',import.meta.url),'utf8'));
test('all authored negative cases are unique, scoped and unexecuted',()=>{
  assert.equal(manifest.schema,'attolang.atto-xp.negatives/1');
  assert.equal(manifest.mustNotPromote,true);
  assert.equal(manifest.status,'NOT_EXECUTED');
  assert.ok(manifest.cases.length>=25);
  const ids=manifest.cases.map(x=>x.id);
  assert.equal(new Set(ids).size,ids.length);
  const groups=new Set(manifest.cases.map(x=>x.category));
  for(const name of ['handle','ui','capability','ffi','receipt','release'])
    assert.ok(groups.has(name),name);
  for(const c of manifest.cases){
    assert.match(c.id,/^N[0-9]{3}$/);
    assert.match(c.attack,/^[a-z0-9-]+$/);
    assert.equal(c.status,'NOT_EXECUTED');
  }
});
test('a claimed unexecuted case cannot become a passing stage',()=>{
  const rec={schema:'attolang.atto-xp.receipt/1',target:'android-arm64',
    adapter:'android-view',stage:'atto-guest',result:'NOT_EXECUTED'};
  assert.equal(assessReceipt(rec).classification,'NOT_PROMOTED');
  rec.result='PASS';
  assert.equal(assessReceipt(rec).classification,'INVALID');
});

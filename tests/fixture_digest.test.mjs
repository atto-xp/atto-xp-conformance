import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyFixtureBytes} from '../lib/fixture_digest.mjs';
const source=Buffer.from('pub fnc main(): int { return 42; }\n');
const correct=createHash('sha256').update(source).digest('hex');
test('hashes actual compiler fixture bytes rather than trusting claim alone',()=>{
  assert.equal(verifyFixtureBytes(source,correct).classification,
    'FIXTURE_BYTES_MATCH_UNAUTHENTICATED');
  assert.equal(verifyFixtureBytes(Buffer.from('return 41'),correct).classification,
    'FIXTURE_DIGEST_MISMATCH');
  assert.equal(verifyFixtureBytes(Buffer.from(''),correct).classification,'INVALID');
  assert.equal(verifyFixtureBytes(source,'f'.repeat(63)).classification,'INVALID');
});
test('caps fixture size, refuses exotic/nonbyte inputs',()=>{
  assert.equal(verifyFixtureBytes(new Uint8Array(65537),correct).classification,'INVALID');
  assert.equal(verifyFixtureBytes({length:source.length},correct).classification,'INVALID');
});

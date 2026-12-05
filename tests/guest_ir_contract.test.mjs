import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateGuestIR} from '../lib/guest_ir_contract.mjs';

const counter=readFileSync(new URL(
  '../vendor/attoxp/atto-xp-examples/guest/counter.ll',import.meta.url),'utf8');
const navigation=readFileSync(new URL(
  '../vendor/attoxp/atto-xp-examples/guest/navigation.ll',import.meta.url),'utf8');

test('both committed AttoLang compiler guest fixtures retain ten ABI definitions',()=>{
  for(const ir of [counter,navigation]){
    assert.deepEqual(validateGuestIR(ir),
      {schema:'atto-xp.guest-abi.exports/1',exportCount:10});
  }
});

test('comment spoof, external declarations, missing and duplicate exports fail closed',()=>{
  const bad=[
    counter.replace('define i64 @axp_guest_init() {',
      '; define i64 @axp_guest_init() {'),
    counter+'\ndefine i64 @axp_guest_init() {\n}\n',
    counter.replace('define i64 @axp_guest_init() {',
      'declare i64 @axp_guest_init()'),
    'target triple = "x86_64-unknown-linux-gnu"\n'+counter,
    '   declare i64 @puts(ptr)\n'+counter,
    counter.replace('define i64 @axp_guest_init() {',
      'define i32 @axp_guest_init() {'),
    counter.replace('define i64 @axp_guest_update(i64 %count, i64 %action) {',
      'define i64 @axp_guest_update(i32 %count, i64 %action) {'),
    counter.replace('define i64 @axp_guest_update(i64 %count, i64 %action) {',
      'define i64 @axp_guest_update(i64 %count) {'),
    counter.replace('define i64 @axp_guest_abi_minor() {',
      'define i64 @axp_guest_unknown() {')
  ];
  for(const ir of bad)assert.throws(()=>validateGuestIR(ir),Error);
});

test('source type and size ceilings cannot be spoofed',()=>{
  for(const value of [null,42,'','; no exports\n','x'.repeat(8*1024*1024+1)])
    assert.throws(()=>validateGuestIR(value),Error);
});

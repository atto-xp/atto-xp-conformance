#!/usr/bin/env node
/* Read-only post-run verifier. Never sends secrets to logs or prints a PASS.
 * Usage: GITHUB_TOKEN=... node scripts/verify_github_run.mjs receipt.json [provenance-v2.json]
 */
import {readFileSync} from 'node:fs';
import {parseCanonicalReceipt} from '../lib/receipt_gate.mjs';
import {verifyGithubObservation} from '../lib/github_api_verifier.mjs';

const args=process.argv.slice(2);
if(args.length<1 || args.length>2){
  console.error('usage: verify_github_run.mjs receipt.json [provenance-v2.json]');
  process.exit(2);
}
let receipt,provenance=null;
try {
  receipt=parseCanonicalReceipt(readFileSync(args[0],'utf8'));
  if(args.length===2) {
    const raw=readFileSync(args[1],'utf8');
    provenance=JSON.parse(raw);
    if(JSON.stringify(provenance)!==raw) throw Error('noncanonical provenance JSON');
  }
} catch (_) {
  console.error('INVALID: canonical input parsing failed');
  process.exit(2);
}
const status=await verifyGithubObservation({
  receipt,provenance,token:process.env.GITHUB_TOKEN||''
});
console.log(JSON.stringify(status));
if(status.classification!=='REVIEW_REQUIRED') process.exitCode=1;

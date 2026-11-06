/* Structural consistency across receipt and independently collected CI fields.
 * This gate does NOT verify GitHub API responses or cryptographic provenance.
 * It cannot elevate a receipt above REVIEW_REQUIRED. */
import {assessReceipt} from './receipt_gate.mjs';

const hex40 = /^[0-9a-f]{40}$/;
function ownData(value, names) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.getPrototypeOf(value) !== Object.prototype) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const keys = Object.keys(descriptors).sort();
  const sorted = [...names].sort();
  return keys.length === sorted.length && keys.every((key, index) =>
    key === sorted[index] && Object.hasOwn(descriptors[key], 'value'));
}
const isInt = x => Number.isSafeInteger(x) && x > 0;
function cleanSteps(s) {
  if (!Array.isArray(s) || Object.getPrototypeOf(s) !== Array.prototype ||
      s.length < 1 || s.length > 80) return false;
  const descriptors = Object.getOwnPropertyDescriptors(s);
  if (Object.keys(descriptors).length !== s.length + 1) return false;
  for (let i=0;i<s.length;i++) {
    const d = descriptors[i];
    if (!d || !Object.hasOwn(d,'value') || typeof d.value !== 'string' ||
        d.value.length === 0) return false;
  }
  return true;
}

export function checkObservedEvidence(receipt, observed) {
  try {
  const assessed = assessReceipt(receipt);
  if (assessed.classification !== 'REVIEW_REQUIRED')
    return Object.freeze({classification:'NOT_PROMOTED',reason:'receipt not structurally eligible'});
  if (!ownData(observed,['head','runId','jobId','attempt','conclusion','steps']))
    return Object.freeze({classification:'INVALID',reason:'invalid observation'});
  if (!hex40.test(observed.head) ||
      !isInt(observed.runId) || !isInt(observed.jobId) ||
      !isInt(observed.attempt) || observed.conclusion !== 'success' ||
      !cleanSteps(observed.steps))
    return Object.freeze({classification:'INVALID',reason:'incomplete observation'});
  const e = receipt.execution;
  if (receipt.source.head !== observed.head ||
      e.runId !== observed.runId || e.jobId !== observed.jobId ||
      e.attempt !== observed.attempt ||
      e.conclusion !== observed.conclusion ||
      e.steps.length !== observed.steps.length ||
      e.steps.some((step,i)=>step !== observed.steps[i]))
    return Object.freeze({classification:'INVALID',reason:'receipt/observation mismatch'});
  // Caller must obtain observation independently; never from the receipt.
  return Object.freeze({classification:'REVIEW_REQUIRED',
    reason:'shape agrees; origin/authenticity still requires independent review'});
  } catch (_) { return Object.freeze({classification:'INVALID',reason:'observation rejected'}); }
}

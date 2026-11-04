/* Independent fixture-byte identity. Does not authenticate Actions runs. */
import {createHash,timingSafeEqual} from 'node:crypto';
const sha=/^[0-9a-f]{64}$/;
export function verifyFixtureBytes(bytes,expectedSha256) {
  if (!(Buffer.isBuffer(bytes) || bytes instanceof Uint8Array) ||
      bytes.byteLength===0 || bytes.byteLength>65536 ||
      typeof expectedSha256!=='string' || !sha.test(expectedSha256))
    return Object.freeze({classification:'INVALID'});
  const digest=createHash('sha256').update(bytes).digest();
  const expected=Buffer.from(expectedSha256,'hex');
  return Object.freeze({classification:timingSafeEqual(digest,expected) ?
    'FIXTURE_BYTES_MATCH_UNAUTHENTICATED' : 'FIXTURE_DIGEST_MISMATCH'});
}

// Structural preflight for the committed compiler-produced guest IR fixtures.
// This is NOT LLVM verification, native linking, or production compiler proof.
import {readFileSync} from 'node:fs';

const contract = JSON.parse(readFileSync(
  new URL('../contracts/guest-exports-v1.json',import.meta.url),'utf8'));
const exportsByName = new Map(contract.functions.map(x=>[x.name,x.arity]));
if(contract.schema!=='atto-xp.guest-abi.exports/1' ||
   contract.returnType!=='i64' || exportsByName.size!==10 ||
   contract.functions.length!==10)
  throw new Error('invalid guest ABI contract');

export function validateGuestIR(ir){
  if(typeof ir!=='string' || Buffer.byteLength(ir,'utf8')>8*1024*1024 || !ir.trim())
    throw new Error('invalid or oversized guest IR');
  const found = new Map();
  for(const line of ir.split(/\r?\n/)){
    const source=line.trim();
    if(!source || source.startsWith(';'))continue;
    if(/^target\s+(triple|datalayout)\b/.test(source))
      throw new Error('target-specific guest IR');
    if(/^declare\b/.test(source) && !/^declare\b[^;]*\s@llvm\.[A-Za-z0-9_.]+\(/.test(source))
      throw new Error('unapproved external declaration');
    if(!/^define\b/.test(source))continue;
    const header=/^define i64 @(axp_guest_[A-Za-z0-9_]+)\(([^)]*)\)\s*(?:#[0-9]+\s*)?\{$/.exec(source);
    if(!header){
      if(source.includes('@axp_guest_'))throw new Error('malformed guest export definition');
      continue;
    }
    const [,name,argumentList]=header;
    if(!exportsByName.has(name))throw new Error('unknown guest ABI export: '+name);
    if(found.has(name))throw new Error('duplicate guest ABI export: '+name);
    const args=argumentList.trim()?argumentList.split(',').map(x=>x.trim()):[];
    if(args.length!==exportsByName.get(name) ||
       args.some(arg=>!/^i64(?:\s+%[A-Za-z_0-9.]+)?$/.test(arg)))
      throw new Error('wrong guest ABI arguments: '+name);
    found.set(name,args.length);
  }
  const missing=[...exportsByName.keys()].filter(name=>!found.has(name));
  if(missing.length)throw new Error('missing guest ABI definitions: '+missing.join(', '));
  return {schema:contract.schema,exportCount:found.size};
}

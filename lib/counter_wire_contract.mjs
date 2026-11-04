/* Executable independent decoder of exact five-byte native counter wire.
 * This is a contract oracle, not oreslang-llvmc or the AttoXP native runtime. */
export function evaluateCounterWire(bytes){
  if(!(bytes instanceof Uint8Array) || bytes.byteLength===0 ||
     bytes.byteLength>1280 || bytes.byteLength%5!==0)
    throw new TypeError('wire shape');
  const owned=Buffer.from(bytes);
  let count=0;
  for(let i=0;i<owned.length;i+=5){
    const op=owned[i],value=owned.readInt32LE(i+1);
    if(op===1)count+=value;
    else if(op===2)count=value;
    else if(op===3 && value===0)count=0;
    else throw new TypeError('invalid opcode');
    if(!Number.isSafeInteger(count) || count<-1000000 || count>1000000)
      throw new RangeError('counter quota');
  }
  return count;
}
export function encodeDeclaredOps(ops){
  if(!Array.isArray(ops) || ops.length<1 || ops.length>256)
    throw new TypeError('ops quota');
  const out=Buffer.alloc(ops.length*5);
  for(let i=0;i<ops.length;i++){
    const item=ops[i];
    if(!Array.isArray(item) || item.length!==2 ||
       !Number.isSafeInteger(item[0]) || item[0]<0 || item[0]>255 ||
       !Number.isSafeInteger(item[1]) ||
       item[1]<-2147483648 || item[1]>2147483647)
      throw new TypeError('invalid declared op');
    out[i*5]=item[0];out.writeInt32LE(item[1],i*5+1);
  }
  return out;
}

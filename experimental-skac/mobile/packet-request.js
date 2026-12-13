export class PacketError extends Error {
 constructor(code,context){super(code);this.code=code;this.context=context;}
}
// Semantic validation is on the opaque compressed packet, before decode or prepare.
export async function requestPacket({url,expected,signal,hash,fetcher,limit,context={}}){
 if(!Number.isSafeInteger(expected.b)||expected.b<1||expected.b>limit)throw new PacketError('packet-budget',context);
 const r=await fetcher(url,{signal,cache:'no-store'});
 if(!r.ok)throw new PacketError('packet-status',{...context,status:r.status});
 const length=r.headers.get('content-length');
 if(length!==null&&Number(length)!==expected.b)throw new PacketError('packet-header-length',{...context,expected:expected.b,received:Number(length)});
 const bytes=new Uint8Array(await r.arrayBuffer());
 if(signal.aborted)throw new PacketError('seek-abandoned',context);
 if(bytes.length!==expected.b)throw new PacketError('packet-short',{...context,expected:expected.b,received:bytes.length});
 if((await hash(bytes))!==expected.sha256)throw new PacketError('packet-hash',context);
 if(signal.aborted)throw new PacketError('seek-abandoned',context);
 return bytes;
}
export function latestSeek(){
 let generation=0, current;
 return {
  begin(){current?.abort();current=new AbortController();return {generation:++generation,signal:current.signal};},
  commit(request,accept){if(request.generation!==generation||request.signal.aborted)return false;accept();return true;},
  close(){generation++;current?.abort();current=undefined;},
 };
}

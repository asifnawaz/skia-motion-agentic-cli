// CPU-side admission only. A hint never changes pose time, layout, audio, or ready state.
const DEFAULT = Object.freeze({leadMs:600, minSlackMs:100, maxPayloadBytes:64*1024});
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=65535;
export function parseWorkload(windows, value){
 if(!Array.isArray(value)||value.length!==windows.length)return null;
 const out=[];
 for(const [i, row] of value.entries()){
  if(!Array.isArray(row)||row.length<1||row.length>5)return null;
  const [peak,...events]=row;
  if(!Array.isArray(peak)||peak.length!==5||!peak.every(count))return null;
  let prev=0;
  for(const e of events){
   if(!Array.isArray(e)||e.length!==3||!e.every(count)||e[0]<=prev||
      e[0]>=windows[i].end-windows[i].ms||e[1]>peak[1]||e[2]>peak[2])return null;
   prev=e[0];
  }
  out.push(events.map(([offset,glows,layers])=>Object.freeze({window:i,atMs:windows[i].ms+offset,glows,layers})));
 }
 return Object.freeze(out.map(Object.freeze));
}
export function nextPreparation(header,{atMs,available,finished=new Set(),freeBytes,playerIdle}, policy=DEFAULT){
 if(!playerIdle||!Number.isFinite(atMs)||!Number.isFinite(freeBytes)||freeBytes<=0||!header.workload)return null;
 const {leadMs,minSlackMs,maxPayloadBytes}=policy;
 if(!Number.isFinite(leadMs)||!Number.isFinite(minSlackMs)||leadMs<=minSlackMs||
    minSlackMs<0||!Number.isSafeInteger(maxPayloadBytes)||maxPayloadBytes<=0)return null;
 const active=header.windows.findIndex(w=>atMs>=w.ms&&atMs<w.end);
 if(active===-1)return null;
 const checked=new Set();
 function hasDependencies(id){
  if(checked.has(id))return true;
  if(!available.has(id)||!header.windows[id].requires.every(hasDependencies))return false;
  checked.add(id);return true;
 }
 for(const id of [active,active+1]){
  const w=header.windows[id];
  if(!w||!available.has(id)||w.b>maxPayloadBytes||w.b>freeBytes||
     !hasDependencies(id))continue;
  for(const e of header.workload[id]){
   const slack=e.atMs-atMs,key=id+':'+e.atMs;
   if(slack>=minSlackMs&&slack<=leadMs&&!finished.has(key))
    return {...e,key,slackMs:slack,admittedPayloadBytes:w.b};
  }
 }
 return null;
}

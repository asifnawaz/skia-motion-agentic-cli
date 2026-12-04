import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const cli=fileURLToPath(new URL('../../bin/skac.js',import.meta.url));
const recipe=fileURLToPath(new URL('./recipe.mjs',import.meta.url));
const cwd=mkdtempSync(join(tmpdir(),'skac-build-bench-'));
const r=(...args)=>execFileSync(process.execPath,[cli,'asset',...args],{cwd,encoding:'utf8'});
const src='catu-after.motion.json';
const same=['--commands=greet@0.1 skip@0.49 greet@0.63','--size=280x366'];
const frames=['--trace=0,195,373,545,720,1100'];
const median=(a)=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
function before(i){
 const pack=`separate-${i}.skmotion`,png=`separate-${i}.png`;
 const texts=[r('check',src,...same,'--trace=0:1500:8'),r('audit',src,...same),
   r('pack',src,'--format=binary',`--out=${pack}`),r('storyboard',pack,...same,...frames,`--out=${png}`)];
 if(texts.some((t)=>!JSON.parse(t).ok)||!existsSync(join(cwd,png)))throw new Error('separate workflow failed');
 return {stdoutBytes:texts.reduce((n,s)=>n+Buffer.byteLength(s),0),pack};
}
function after(i){
 const text=r('build',src,...same,...frames,`--out=verified-${i}`);
 const result=JSON.parse(text);
 if(!result.ok||result.frames!==6)throw new Error('build workflow failed');
 return {stdoutBytes:Buffer.byteLength(text),pack:result.pack};
}
function timed(fn,i){const start=performance.now(),out=fn(i);return {...out,ms:Math.round(performance.now()-start)};}
try{
 execFileSync(process.execPath,[recipe,cwd],{cwd});
 before('warmup');after('warmup');
 const old=[],now=[];
 for(let i=0;i<5;i++){
  if(i%2===0){old.push(timed(before,i));now.push(timed(after,i));}
  else{now.push(timed(after,i));old.push(timed(before,i));}
  if(!readFileSync(join(cwd,old.at(-1).pack)).equals(readFileSync(now.at(-1).pack)))throw new Error('benchmark workflows emitted different packs');
 }
 const m=(set,k)=>median(set.map(x=>x[k]));
 console.log(JSON.stringify({trials:5,before:{commands:4,medianMs:m(old,'ms'),medianStdoutBytes:m(old,'stdoutBytes')},
  after:{commands:1,medianMs:m(now,'ms'),medianStdoutBytes:m(now,'stdoutBytes')}},null,2));
} finally {rmSync(cwd,{recursive:true,force:true});}

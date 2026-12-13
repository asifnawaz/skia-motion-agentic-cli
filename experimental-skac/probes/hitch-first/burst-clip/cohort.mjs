/** QA compiler: keep resource selection stable over a coupled fade rather than flip at a moving threshold.
 * Input is a bounded list of deterministic source pose counts generated offline.
 * These ranges are optimisation hints, not a machine state or an authority on visibility.
 */
export function fadeCohorts(samples, {minimum=10,minRise=4,maxFrames=120}={}) {
  for(const n of [minimum,minRise,maxFrames])if(!Number.isSafeInteger(n)||n<=0)throw new TypeError('invalid cohort parameters');
  const out=[];
  let start=-1;
  for(let i=0;i<samples.length;i++){
    const current=samples[i].candidates;
    if(!Number.isSafeInteger(current)||current<0)throw new TypeError('invalid candidate count');
    if(start>=0){
      if(!current){out.push([start,i]);start=-1;}
      else if(i-start>=maxFrames){start=-1;} // unknown end: prefer no hint to a cut during a fade
      continue;
    }
    const prior=i===0?0:samples[i-1].candidates;
    if(current>=minimum && current-prior>=minRise)start=i;
  }
  return out;
}

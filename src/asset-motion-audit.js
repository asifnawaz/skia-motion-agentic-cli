/** Content heuristics are advisory. Only explicitly configured budgets are hard constraints. */
export function auditMotion(rows, channels, { maxStep, maxHold, epsilon }) {
  const reports = [];
  const findings = [];
  const suspects = [];
  let stationary = 0, discrete = 0;
  for (const channel of channels) {
    const values = rows.map((row) => row.channels[channel]);
    const range = Math.max(...values) - Math.min(...values);
    if (range <= epsilon) { stationary++; continue; }
    const twoValues = new Set(values).size <= 2;
    if (twoValues) discrete++;
    const edges = rows.slice(1).map((row, i) => ({
      fromMs: rows[i].t_ms, toMs: row.t_ms, from: values[i], to: values[i + 1],
      delta: Math.abs(values[i + 1] - values[i]),
    }));
    const steps = edges.filter((edge) => edge.delta > epsilon);
    const peakStep = steps.reduce((peak, edge) => !peak || edge.delta > peak.delta ? edge : peak, null);
    let longestHold = null, supportedHold = null;
    for (let i = 1; i < steps.length; i++) {
      const fromMs = steps[i - 1].toMs, toMs = steps[i].fromMs;
      const durationMs = toMs - fromMs;
      if (durationMs <= 0) continue;
      const hold = { fromMs, toMs, durationMs, value: steps[i - 1].to };
      if (!longestHold || durationMs > longestHold.durationMs) longestHold = hold;
      if (i >= 2 && i <= steps.length - 2 && (!supportedHold || durationMs > supportedHold.durationMs)) supportedHold = hold;
    }
    const fraction = peakStep ? peakStep.delta / range : 0;
    reports.push({ channel, changes: steps.length, range, peakStep, longestHold, fraction });
    if (maxStep !== undefined && peakStep && peakStep.delta > maxStep) {
      findings.push({ code: 'motion-step-budget', channel, budget: maxStep, ...peakStep });
    }
    if (maxHold !== undefined && longestHold && longestHold.durationMs > maxHold) {
      findings.push({ code: 'motion-hold-budget', channel, budget: maxHold, ...longestHold });
    }
    // Visibility switches are often intentional. Only infer a snap from a channel with a continuous component.
    if (!twoValues && peakStep && fraction >= 0.25 && peakStep.toMs - peakStep.fromMs <= 35) {
      suspects.push({ code: 'motion-snap-candidate', channel, ...peakStep, fractionOfRange: +fraction.toFixed(3), score: fraction / 0.25 });
    }
    if (!twoValues && supportedHold && supportedHold.durationMs >= 110) {
      suspects.push({ code: 'motion-hold-candidate', channel, ...supportedHold, score: supportedHold.durationMs / 110 });
    }
  }
  reports.sort((a, b) => b.fraction - a.fraction);
  suspects.sort((a, b) => b.score - a.score);
  return { scannedChannels: channels.length, movingChannels: reports.length, stationary, discrete, channels: reports, findings,
    suspectCount: suspects.length, suspects: suspects.slice(0, 12) };
}

/** Estimate visible translation changes relative to the size of the thing that moves.
 * This is an authored-motion diagnostic, never a display-timing or visual assertion. */
export function auditCadence(nodes, pairs, frameRate) {
  const targets = [];
  let skippedBranches = 0;
  const visit = (node, parent, where) => {
    const state = {
      x: [...parent.x, node.x ?? 0], y: [...parent.y, node.y ?? 0],
      alpha: [...parent.alpha, node.opacity ?? 1],
    };
    if (node.kind === 'group') {
      if (node.row || node.repeat || node.anchor || (node.rotation ?? 0) !== 0 ||
          (node.scaleX ?? 1) !== 1 || (node.scaleY ?? 1) !== 1) { skippedBranches++; return; }
      node.children.forEach((child, i) => visit(child, state, `${where}.children[${i}]`));
      return;
    }
    if (![...state.x, ...state.y].some((x) => typeof x === 'string')) return;
    if (['ellipse','roundRect','image'].includes(node.kind) &&
        typeof node.width === 'number' && node.width > 0 && typeof node.height === 'number' && node.height > 0) {
      targets.push({ ...state, where, kind: node.kind, width: node.width, height: node.height });
      return;
    }
    if (node.kind === 'path' && node.stroke && !node.fill && !node.stroke.trim && !node.stroke.dash &&
        typeof node.stroke.width === 'number' && node.stroke.width > 0 && node.commands.length % 2 === 0 && node.commands.length <= 4096) {
      const segments = [];
      for (let i=0;i<node.commands.length;i+=2) {
        const [a,b] = [node.commands[i], node.commands[i+1]];
        if (a[0] !== 'M' || b[0] !== 'L' || ![...a.slice(1),...b.slice(1)].every(Number.isFinite)) { skippedBranches++; return; }
        segments.push([b[1]-a[1],b[2]-a[2]]);
      }
      if (segments.length) targets.push({ ...state, where, kind: 'streak', stroke: node.stroke.width, segments });
      return;
    }
    skippedBranches++;
  };
  nodes.forEach((node,i) => visit(node, {x:[],y:[],alpha:[]}, `nodes[${i}]`));
  const value = (x, channels) => typeof x === 'string' ? channels[x] : x;
  const sum = (items, channels) => items.reduce((a,x) => a + value(x, channels), 0);
  const opacity = (items, channels) => items.reduce((a,x) => a * Math.max(0, Math.min(1, value(x, channels))), 1);
  const findings = [];
  for (const target of targets) {
    let peak = null;
    const motion = [];
    for (const [from,to] of pairs) {
      if (!(opacity(target.alpha,from.channels) > .05 && opacity(target.alpha,to.channels) > .05)) continue;
      const dx=sum(target.x,to.channels)-sum(target.x,from.channels);
      const dy=sum(target.y,to.channels)-sum(target.y,from.channels);
      const step=Math.hypot(dx,dy);
      if (!(step >= 2)) continue;
      const ux=dx/step,uy=dy/step;
      const sizes=target.segments ? target.segments.map(([x,y])=>Math.abs(x*ux+y*uy)+target.stroke).sort((a,b)=>a-b) : null;
      const footprint=sizes ? sizes[Math.floor(sizes.length/2)] : target.kind==='ellipse'
        ? Math.hypot(target.width*ux,target.height*uy) : target.width*Math.abs(ux)+target.height*Math.abs(uy);
      const ratio=step/footprint;
      const hit={ ratio, step, footprint, fromMs:from.t_ms, toMs:to.t_ms };
      motion.push(hit);
      if (ratio>1 && (!peak || ratio>peak.ratio)) peak=hit;
    }
    if (peak) {
      motion.sort((a,b)=>a.ratio-b.ratio);
      const typical=motion[Math.floor(motion.length/2)];
      findings.push({ code:'translation-sampling-candidate', where:target.where, kind:target.kind,
        affectedPairs:motion.filter(x=>x.ratio>1).length, motionPairs:motion.length,
        typicalRatio:typical.ratio, typicalStep:typical.step, ...peak,
        possibleWrapOrCut:motion.length>2 && peak.ratio>8*typical.ratio });
    }
  }
  findings.sort((a,b)=>b.typicalRatio-a.typicalRatio || b.ratio-a.ratio);
  return { frameRate, sampledPairs:pairs.length, scannedNodes:targets.length, skippedBranches, candidateCount:findings.length,
    suspects:findings.slice(0,12).map(f=>Object.fromEntries(Object.entries(f).map(([k,v])=>[k,typeof v==='number'?+v.toFixed(3):v]))) };
}

/** Sample real frame intervals across long clips instead of mistaking a coarse trace interval for one frame. */
export function cadenceTimes(from, to, fps) {
  const first=Math.ceil(from*fps/1000), last=Math.floor(to*fps/1000);
  const edges=Math.max(0,last-first);
  return Array.from({length:Math.min(edges,240)},(_,i)=>{
    const k=first+(edges<=240?i:Math.floor(i*(edges-1)/239));
    return [k*1000/fps,(k+1)*1000/fps];
  });
}

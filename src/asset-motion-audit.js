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

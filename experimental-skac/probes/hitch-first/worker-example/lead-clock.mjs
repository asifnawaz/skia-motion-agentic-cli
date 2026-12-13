// Diagnostic, not a production clock. Never release a future frame. At most
// one display recording is prepared ahead, budgeted with the native queue.
export const cadenceMs = 1000 / 30;
export function leadClock(elapsed, base, end, last, held, queue, lead, ready) {
  'worklet';
  const at = Math.max(0, elapsed);
  const due = Math.min(end, base + Math.floor(at / cadenceMs) * cadenceMs);
  if (held !== null) return { due, release: held <= due && queue < 2, record: null };
  const eligible = Math.min(end, base + Math.floor((at + lead) / cadenceMs) * cadenceMs);
  // Future preparation must not turn an early prefetch miss into a playback
  // stall. It can be retried once that chunk arrives without disturbing audio.
  const target = ready ? eligible : due;
  return { due, release: false, record: queue < 2 && target > last ? target : null };
}

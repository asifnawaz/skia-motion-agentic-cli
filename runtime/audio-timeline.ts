import { advance, compile, pose, simulatedClock, start, writeProblem, type Clips, type Machine, type Snapshot, type Write } from '../templates/motion/machine';

/** Audio drives motion. This module does not play audio or read a clock itself. */
export type MotionAudioSyncCue = Readonly<{ name: string; ms: number }>;
export type MotionAudioCueBatch = Readonly<{ rewind: boolean; cues: readonly MotionAudioSyncCue[] }>;

function validateCues(input: readonly MotionAudioSyncCue[]) {
  let last = -1;
  const atTime = new Set<string>();
  return input.map(({ name, ms }, i) => {
    if (typeof name !== 'string' || !name || !Number.isFinite(ms) || ms < 0 || ms < last) {
      throw new Error(`cues[${i}]: expected a trigger name and nonnegative, non-decreasing ms`);
    }
    if (ms !== last) atTime.clear();
    if (atTime.has(name)) throw new Error(`cues[${i}]: duplicate trigger "${name}" at ${ms} ms`);
    atTime.add(name);
    last = ms;
    return { name, ms };
  });
}

/** Feed elapsed media time (milliseconds), not wall time. On rewind, reset the target before applying the returned cues. */
export function createAudioCueCursor(input: readonly MotionAudioSyncCue[]) {
  const schedule = validateCues(input);
  let next = 0;
  let previous = -1;
  function reset() { next = 0; previous = -1; }
  return {
    reset,
    sample(ms: number): MotionAudioCueBatch {
      if (!Number.isFinite(ms) || ms < 0) throw new Error('expected nonnegative finite media time in milliseconds');
      const rewind = ms < previous;
      if (rewind) reset();
      const from = next;
      while (next < schedule.length && schedule[next]!.ms <= ms) next++;
      previous = ms;
      return { rewind, cues: schedule.slice(from, next) };
    },
  };
}


const MAX_TIMELINE_MS = 120_000;
const MAX_CUES = 1000;
const CHECKPOINT_STRIDE = 32;
export type AudioMotionTimeline = ReturnType<typeof prepareAudioMotionTimeline>;
export type AudioMotionTimelineState = { snapshot: Snapshot; nextCue: number };

/** Prepare once per asset and cue sheet. No audio dependency; the host owns play, pause and seek. */
export function prepareAudioMotionTimeline(machine: Machine, clips: Clips, durationMs: number, cues: readonly MotionAudioSyncCue[] = []) {
  if (!Number.isFinite(durationMs) || durationMs < 1 || durationMs > MAX_TIMELINE_MS) {
    throw new RangeError('motion timeline duration must be 1 to 120000 ms');
  }
  if (cues.length > MAX_CUES) throw new RangeError('motion timeline accepts up to 1000 cues');
  const compiled = compile(machine, clips);
  const writes: Write[] = validateCues(cues).map(({ name, ms }) => {
    if (ms > durationMs) throw new RangeError(`cue "${name}" exceeds motion timeline duration`);
    const problem = writeProblem(compiled, name, true);
    if (machine.values?.[name]?.type !== 'trigger' || problem) throw new Error(`cue "${name}" must name an input trigger: ${problem ?? 'not a trigger'}`);
    return { at: ms, value: name, to: true };
  });
  const clock = simulatedClock(machine);
  const initial = start(compiled);
  // With no writes and no transitions, layers enter once at zero and sample from media time.
  // Pre-enter them once; evaluating time never has to clone their layer states.
  const steady = writes.length === 0 && compiled.layers.every((layer) => layer.trans.length === 0)
    ? advance(compiled, initial, 0, [], clock) : undefined;
  const checkpoints: AudioMotionTimelineState[] = [];
  let next = 0, snapshot = initial;
  while (next + CHECKPOINT_STRIDE < writes.length) {
    let end = next + CHECKPOINT_STRIDE;
    const time = writes[end - 1]!.at;
    // Keep simultaneous inputs atomic; a snapshot must contain all writes at its time.
    while (end < writes.length && writes[end]!.at === time) end++;
    snapshot = advance(compiled, snapshot, time, writes.slice(next, end), clock);
    checkpoints.push({ snapshot, nextCue: end });
    next = end;
  }
  return { compiled, clock, writes, durationMs, initial, steady, checkpoints };
}

/** Sample all layers at a host media position. Only writes crossed since the last sample are
 * advanced; a backward seek resumes from the nearest prefilled checkpoint, or zero.
 * No events are dispatched to the host. */
export function sampleAudioMotionTimeline(
  timeline: AudioMotionTimeline, clips: Clips, timeMs: number,
  previous?: AudioMotionTimelineState, reduced = false, defaults?: Readonly<Record<string, number>>,
) {
  'worklet';
  const { compiled, clock, writes, durationMs, initial, steady, checkpoints } = timeline;
  const time = Math.max(0, Math.min(durationMs, Number.isFinite(timeMs) ? timeMs : 0));
  if (steady) {
    const snapshot = previous?.snapshot.t === time ? previous.snapshot : { ...steady, t: time };
    return { state: { snapshot, nextCue: 0 }, channels: pose(compiled, clips, snapshot, time, clock, reduced, defaults).channels };
  }
  let resume = previous && previous.snapshot.t <= time ? previous : undefined;
  // The table is bounded to 31 entries. Don't reprocess history after a cold or backward seek.
  if (!resume || resume.snapshot.t < time) {
    for (let i = checkpoints.length - 1; i >= 0; i--) {
      const entry = checkpoints[i]!;
      if (entry.snapshot.t <= time) {
        if (!resume || entry.snapshot.t > resume.snapshot.t) resume = entry;
        break;
      }
    }
  }
  const first = resume?.nextCue ?? 0;
  let next = first;
  while (next < writes.length && writes[next]!.at <= time) next++;
  const snapshot = resume?.snapshot.t === time
    ? resume.snapshot
    : advance(compiled, resume?.snapshot ?? initial, time, writes.slice(first, next), clock);
  return { state: { snapshot, nextCue: next }, channels: pose(compiled, clips, snapshot, time, clock, reduced, defaults).channels };
}

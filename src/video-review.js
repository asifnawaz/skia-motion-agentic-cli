import { spawnSync } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { describeVideo } from './video-parity.js';
import { fail } from './util.js';

const FPS = 5;
const MAX_SECONDS = 120;
const MAX_SAMPLES = FPS * MAX_SECONDS;
const WINDOW_SAMPLES = 3 * FPS;
const EVENT_THRESHOLD = 6; // mean absolute luma change on a 0–255 scale
const input = (path) => ['-protocol_whitelist', 'file', '-f', 'mov', '-threads', '1', '-i', path];
const rounded = (x) => Math.round(x * 1000) / 1000;
const ms = (i) => i * 1000 / FPS;

function ffmpeg(args, maxBuffer) {
  const result = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', ...args], { timeout: 90_000, maxBuffer, windowsHide: true });
  if (result.status !== 0) fail('could not decode or render video review', 'check the local MP4 files and FFmpeg installation');
  return result.stdout;
}

function samples(path, w, h) {
  const frameBytes = w * h;
  const pixels = ffmpeg([...input(path), '-an', '-sn', '-map', '0:v:0', '-filter_threads', '1',
    '-vf', `setpts=PTS-STARTPTS,fps=${FPS},scale=${w}:${h}:flags=area,format=gray`,
    '-frames:v', String(MAX_SAMPLES + 1), '-c:v', 'rawvideo', '-threads:v', '1', '-f', 'rawvideo', '-'],
  (MAX_SAMPLES + 1) * frameBytes + 128 * 1024);
  if (pixels.length < frameBytes || pixels.length % frameBytes) fail('video review produced no complete sample frames', 'pass a decodable local video');
  return Array.from({ length: pixels.length / frameBytes }, (_, i) => pixels.subarray(i * frameBytes, (i + 1) * frameBytes));
}

function difference(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

function evidenceSheet(paths, output, hits, aspect, force) {
  if (extname(output).toLowerCase() !== '.png' || paths.includes(output)) fail('video review output must be a separate PNG file', 'use --out=review.png');
  if (existsSync(output) && !force) fail('video review sheet already exists', 'choose another path or use --force');
  const width = Math.max(2, Math.round(Math.min(240, 360 * aspect) / 2) * 2);
  const height = Math.max(2, Math.min(360, Math.round(width / aspect / 2) * 2));
  mkdirSync(dirname(output), { recursive: true });
  const temp = mkdtempSync(join(dirname(output), '.skac-review-'));
  try {
    const dest = join(temp, 'sheet.png');
    const args = [], filters = [];
    for (const [n, hit] of hits.entries()) {
      paths.forEach((p, i) => {
        args.push('-ss', String(hit.inspectMs / 1000), ...input(p));
        filters.push(`[${n * 2 + i}:v]scale=${width}:${height}:flags=area,setsar=1[f${n}_${i}]`);
      });
      filters.push(`[f${n}_0][f${n}_1]hstack=inputs=2[r${n}]`);
    }
    if (hits.length > 1) filters.push(hits.map((_, n) => `[r${n}]`).join('') + `vstack=inputs=${hits.length}[sheet]`);
    ffmpeg([...args, '-filter_complex_threads', '1', '-filter_complex', filters.join(';'),
      '-map', hits.length > 1 ? '[sheet]' : '[r0]', '-frames:v', '1', '-threads:v', '1', '-update', '1', dest], 128 * 1024);
    if (!existsSync(dest)) fail('no paired frames were available for the review sheet', 'check that both videos cover the reported times');
    try {
      if (force) renameSync(dest, output);
      else linkSync(dest, output);
    } catch (error) {
      if (error?.code === 'EEXIST') fail('video review sheet already exists', 'choose another path or use --force');
      throw error;
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  return { file: output, order: 'top to bottom, reference left, candidate right', timesMs: hits.map((hit) => hit.inspectMs) };
}

/** Review temporal pacing as well as the picture, without claiming a semantic or exact match. */
export function compareVideoReview(paths, { out, force, size, frames } = {}, cwd = process.cwd()) {
  if (paths.length !== 2 || size !== undefined || frames !== undefined) {
    fail('review needs two videos and an optional PNG path', 'skac compare reference.mp4 candidate.mp4 --review --out=review.png');
  }
  const [reference, candidate] = paths.map((p) => describeVideo(p, cwd));
  const aspect = reference.width / reference.height;
  if (Math.abs(aspect / (candidate.width / candidate.height) - 1) > 0.01) {
    fail('video review needs the same crop and aspect ratio', 'export both videos with the same framing and start time');
  }
  const longest = 96;
  const w = Math.max(1, Math.round(Math.min(longest, longest * aspect)));
  const h = Math.max(1, Math.round(Math.min(longest, longest / aspect)));
  const [a, b] = [reference, candidate].map(({ path }) => samples(path, w, h));
  const total = Math.min(MAX_SAMPLES, a.length, b.length);
  const windows = [];
  for (let start = 0; start < total; start += WINDOW_SAMPLES) {
    const end = Math.min(total, start + WINDOW_SAMPLES);
    let sum = 0, peakDiff = -1, refPeak = 0, candidatePeak = 0;
    let worst = start, missingAt = start, extraAt = start, maxGap = -Infinity, minGap = Infinity;
    for (let i = start; i < end; i++) {
      const image = difference(a[i], b[i]);
      sum += image;
      if (image > peakDiff) { peakDiff = image; worst = i; }
      if (i < 2) continue;
      const ar = difference(a[i], a[i - 2]), br = difference(b[i], b[i - 2]);
      refPeak = Math.max(refPeak, ar); candidatePeak = Math.max(candidatePeak, br);
      if (ar - br > maxGap) { maxGap = ar - br; missingAt = i; }
      if (ar - br < minGap) { minGap = ar - br; extraAt = i; }
    }
    const missingEvent = refPeak >= EVENT_THRESHOLD && candidatePeak < EVENT_THRESHOLD;
    const unexpectedEvent = candidatePeak >= EVENT_THRESHOLD && refPeak < EVENT_THRESHOLD;
    windows.push({ startMs: ms(start), endMs: ms(end), meanLumaDifference: rounded(sum / (end - start)),
      peakLumaDifference: rounded(peakDiff), referenceMotionPeak: rounded(refPeak), candidateMotionPeak: rounded(candidatePeak),
      missingEvent, unexpectedEvent, inspectMs: ms(missingEvent ? missingAt : unexpectedEvent ? extraAt : worst) });
  }
  const missing = windows.filter((w) => w.missingEvent);
  const unexpected = windows.filter((w) => w.unexpectedEvent);
  const hotspots = [...windows].filter((w) => w.meanLumaDifference > 0).sort((a, b) =>
    b.meanLumaDifference - a.meanLumaDifference || a.startMs - b.startMs).slice(0, 3);
  const hits = [...new Set([...missing, ...hotspots])].slice(0, 3);
  const sheet = out ? evidenceSheet([reference.path, candidate.path], resolve(cwd, out),
    hits.length ? hits : [windows[0]], aspect, force) : undefined;
  return { ok: true, comparison: 'sampled-video-review', scope: a.length > MAX_SAMPLES || b.length > MAX_SAMPLES ? 'prefix' : 'overlap',
    sampledFrames: { reference: Math.min(a.length, MAX_SAMPLES), candidate: Math.min(b.length, MAX_SAMPLES), compared: total },
    referenceMs: Math.round(reference.duration * 1000), candidateMs: Math.round(candidate.duration * 1000),
    sampling: { fps: FPS, width: w, height: h, motionLagMs: 400, eventThreshold: EVENT_THRESHOLD },
    windows, missingEventWindows: missing.length, unexpectedEventWindows: unexpected.length, worstWindows: hotspots, ...(sheet && { sheet }), audioCompared: false,
    note: 'Inspect the flagged windows. This samples the picture and motion, not pixel parity, audio, caption legibility, or intentional creative differences.' };
}

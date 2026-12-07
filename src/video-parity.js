import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fail, run } from './util.js';

const MAX_FRAMES = 3600;
export const describeVideo = (name, cwd) => {
  const path = resolve(cwd, name);
  if (!statSync(path, { throwIfNoEntry: false })?.isFile()) fail(`video file not found: ${name}`, 'pass two local video files');
  const inspected = run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov',
    '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate:format=duration', '-of', 'json', '-i', path],
  { timeout: 15_000, maxBuffer: 128 * 1024 });
  if (inspected.code !== 0) fail(`could not inspect video: ${name}`, 'pass a local MP4 or MOV video and ensure ffprobe is installed');
  const result = JSON.parse(inspected.stdout);
  const video = result.streams?.[0];
  if (!video || video.width < 1 || video.height < 1 || video.width > 3840 || video.height > 3840) {
    fail(`no supported video stream in ${name}`, 'pass an MP4 or MOV with a video stream up to 3840 pixels on either side');
  }
  return { path, width: video.width, height: video.height, fps: video.avg_frame_rate, duration: Number(result.format?.duration) };
};

function hashes(path, limit, resize) {
  const vf = `${resize ? `scale=${resize[0]}:${resize[1]}:flags=area,` : ''}format=rgb24`;
  const result = run('ffmpeg', [
    '-nostdin', '-v', 'error', '-threads', '1', '-filter_threads', '1', '-protocol_whitelist', 'file', '-f', 'mov', '-i', path,
    '-map', '0:v:0', '-an', '-sn', '-vf', vf, '-fps_mode', 'passthrough', '-frames:v', String(limit + 1),
    '-c:v', 'rawvideo', '-threads:v', '1', '-f', 'framehash', '-hash', 'sha256', '-',
  ], { timeout: 120_000, maxBuffer: 4 * 1024 * 1024 });
  if (result.code !== 0) fail(`could not decode parity frames for ${path}`, 'use a local video, ffmpeg and a bounded --frames sample');
  const base = /^#tb 0: (\d+)\/(\d+)$/m.exec(result.stdout);
  const frames = result.stdout.split('\n').filter((line) => /^\s*0,/.test(line)).map((line) => {
    const [, , pts, , , hash] = line.split(',').map((part) => part.trim());
    return { pts: BigInt(pts), hash };
  });
  if (!base || !frames.length) fail(`no decodable frames in ${path}`, 'pass a video with a decodable first stream');
  return { num: BigInt(base[1]), den: BigInt(base[2]), complete: frames.length <= limit, frames: frames.slice(0, limit) };
}

export function compareVideoParity(paths, { frames, size } = {}, cwd = process.cwd()) {
  if (paths.length !== 2) fail('parity needs a reference and a candidate', 'skac compare original.mp4 candidate.mp4 --parity');
  const limit = frames === undefined ? MAX_FRAMES : Number(frames);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_FRAMES) fail(`frames must be 1–${MAX_FRAMES}`, 'pass --frames=180 to compare an opening beat');
  const resize = size === undefined ? undefined : /^([1-9]\d{0,3})x([1-9]\d{0,3})$/.exec(size)?.slice(1).map(Number);
  if (size !== undefined && (!resize || resize.some((side) => side > 3840))) fail('invalid parity --size', 'use a size such as 540x960');
  const [reference, candidate] = paths.map((path) => describeVideo(path, cwd));
  const sameResolution = reference.width === candidate.width && reference.height === candidate.height;
  if (!sameResolution && !resize) fail('videos have different dimensions', 'use --size for a normalized comparison; it cannot prove native-resolution parity', { reference, candidate });
  const a = hashes(reference.path, limit, resize);
  const b = hashes(candidate.path, limit, resize);
  const comparedFrames = Math.min(a.frames.length, b.frames.length);
  let differentFrames = 0;
  let timingMismatches = 0;
  let firstDifference;
  for (let i = 0; i < comparedFrames; i++) {
    const ptsA = a.frames[i].pts - a.frames[0].pts;
    const ptsB = b.frames[i].pts - b.frames[0].pts;
    const timing = ptsA * a.num * b.den !== ptsB * b.num * a.den;
    const pixels = a.frames[i].hash !== b.frames[i].hash;
    if (timing) timingMismatches++;
    if (pixels) differentFrames++;
    if ((timing || pixels) && !firstDifference) {
      firstDifference = { frame: i, referenceMs: Math.round(Number(ptsA * a.num) / Number(a.den) * 1000), pixels, timing };
    }
  }
  const complete = a.complete && b.complete;
  const comparedWindowMatches = !differentFrames && !timingMismatches;
  const exactVideo = !resize && sameResolution && complete && a.frames.length === b.frames.length && comparedWindowMatches;
  return { ok: comparedWindowMatches && a.frames.length === b.frames.length, comparison: 'decoded-video-rgb24',
    scope: complete ? 'full' : 'prefix', normalized: !!resize, comparedFrames, referenceFrames: a.frames.length, candidateFrames: b.frames.length,
    differentFrames, timingMismatches, firstDifference: firstDifference ?? null, exactVideo, audioCompared: false, reference, candidate };
}

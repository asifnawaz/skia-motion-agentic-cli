import { spawn, spawnSync } from 'node:child_process';
import { constants, fstatSync, closeSync, linkSync, mkdirSync, mkdtempSync, openSync, readSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { openAssetRaster } from './asset-canvaskit.js';
import { CliError, fail } from './util.js';

const FORMATS = { 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/mp4': 'mov', 'audio/aac': 'aac' };
const LOCAL_MIMES = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac' };
const PIXEL_BUDGET = 4_000_000_000;
const AUDIO_BUDGET = 32 * 1024 * 1024;
const VIDEO_BUDGET = 256 * 1024 * 1024;
const VIDEO_HINT = 'use FFmpeg and ffprobe with the libx264 and AAC encoders on PATH';

export function videoTiming({ duration, fps = 30, width, height }) {
  if (!Number.isInteger(fps) || fps < 1 || fps > 60) fail('invalid asset video fps', 'use an integer from 1 to 60');
  if (!Number.isFinite(duration) || duration <= 0 || duration > 60_000) fail('invalid asset video duration', 'use --duration-ms=1 to 60000, or a non-empty named clip');
  if (![width, height].every((n) => Number.isInteger(n) && n >= 2 && n <= 1920 && n % 2 === 0)) {
    fail('invalid asset video size', 'use two even dimensions from 2 to 1920, like --size=720x960');
  }
  const frames = Math.ceil(duration * fps / 1000);
  if (frames > 1800 || frames * width * height > PIXEL_BUDGET) {
    fail('asset video exceeds the render budget', 'lower the size or fps, or split the scene into shorter videos');
  }
  return { fps, frames, durationMs: frames * 1000 / fps, times: Array.from({ length: frames }, (_, n) => n * 1000 / fps) };
}

function probe(path, input = []) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', ...input, '-show_entries', 'stream=codec_name,codec_type,duration,width,height,nb_frames,avg_frame_rate:format=duration', '-of', 'json', '-i', path], {
    encoding: 'utf8', timeout: 15000, maxBuffer: 128 * 1024, windowsHide: true,
  });
  if (r.error?.code === 'ENOENT') fail('ffprobe was not found', VIDEO_HINT);
  if (r.error || r.status !== 0) return undefined;
  try { return JSON.parse(r.stdout); } catch { return undefined; }
}

function fromLocalAudio(path) {
  const mime = LOCAL_MIMES[extname(path).toLowerCase()];
  if (!mime) fail('unsupported local audio type', 'use a local .mp3, .wav, .m4a or .aac file');
  let fd;
  try {
    const before = statSync(path);
    if (!before.isFile() || before.size <= 0 || before.size > AUDIO_BUDGET) {
      fail('invalid local audio size', 'use a nonempty regular file up to 32 MiB');
    }
    fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size <= 0 || stat.size > AUDIO_BUDGET || stat.dev !== before.dev || stat.ino !== before.ino) {
      fail('local audio changed while opening it', 'choose a stable regular file up to 32 MiB');
    }
    const bytes = Buffer.allocUnsafe(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!count) fail('local audio changed while reading it', 'choose a stable audio file');
      offset += count;
    }
    return { mime, bytes };
  } catch (error) {
    if (error instanceof CliError) throw error;
    fail('cannot read local audio', 'choose a readable local MP3, WAV, M4A or AAC file');
  } finally { if (fd !== undefined) closeSync(fd); }
}

function prepareAudio(resource, name, stage, kind) {
  const corrupt = () => fail(`${kind} audio "${name}" is not a playable audio-only file`,
    'use one MP3, WAV, M4A, or AAC stream with a positive duration of up to 120 seconds and no video');
  let bytes, mime;
  if (typeof resource === 'string') {
    const match = /^data:(audio\/(?:mpeg|wav|mp4|aac));base64,([A-Za-z0-9+/]+={0,2})$/.exec(resource);
    if (!match) corrupt();
    if (Math.ceil(match[2].length * 3 / 4) - 2 > AUDIO_BUDGET) fail('embedded audio exceeds 32 MiB', 'embed a smaller audio resource');
    mime = match[1];
    bytes = Buffer.from(match[2], 'base64');
  } else if (resource?.bytes instanceof Uint8Array) {
    mime = resource.mime;
    bytes = resource.bytes;
  }
  if (!FORMATS[mime] || !bytes?.length) corrupt();
  if (bytes.length > AUDIO_BUDGET) fail('embedded audio exceeds 32 MiB', 'embed a smaller audio resource');
  const file = join(stage, 'audio');
  writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
  const demuxer = FORMATS[mime];
  const result = probe(file, ['-f', demuxer]);
  const duration = Number(result?.streams?.[0]?.duration ?? result?.format?.duration);
  if (result?.streams?.length !== 1 || result.streams[0]?.codec_type !== 'audio'
    || !Number.isFinite(duration) || duration <= 0 || duration > 120) corrupt();
  return { file, demuxer, durationMs: duration * 1000 };
}

function feed(stream, bytes) {
  return new Promise((resolve, reject) => stream.write(bytes, (error) => error ? reject(error) : resolve()));
}

/** Cache only consecutive identical inputs for this export. Each frame still goes to the encoder.
 * A single Node buffer owns the pixels while the pipe writes. CanvasKit's borrowed
 * WASM view can move if another render grows memory; it never goes into the pipe.
 */
function frameReader(raster) {
  let previous, bytes, rasterizedFrames = 0;
  const matches = (a, b) => {
    if (a === b) return true;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length
      && keys.every((key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]));
  };
  return {
    read(row) {
      if (!previous || !matches(previous.channels, row.channels) || !matches(previous.values, row.values)) {
        const pixels = raster.pixels(row.channels, row.values);
        bytes ??= Buffer.allocUnsafe(pixels.byteLength);
        bytes.set(pixels);
        previous = row;
        rasterizedFrames += 1;
      }
      return bytes;
    },
    count: () => rasterizedFrames,
  };
}

async function encode({ raster, rows, fps, frames, durationMs, size, audio, output }) {
  const reader = frameReader(raster);
  const inputAudio = audio ? ['-protocol_whitelist', 'file', '-f', audio.demuxer, '-threads', '1', '-i', audio.file] : [];
  const outputAudio = audio ? ['-map', '1:a:0', '-af', 'apad', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2'] : ['-an'];
  const ffmpeg = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-xerror', '-nostdin', '-n',
    '-protocol_whitelist', 'pipe', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-video_size', `${size.width}x${size.height}`,
    '-framerate', String(fps), '-i', 'pipe:0', ...inputAudio, '-map', '0:v:0', ...outputAudio,
    '-filter_threads', '1', '-filter_complex_threads', '1', '-threads', '2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '19',
    '-t', (durationMs / 1000).toFixed(9), '-movflags', '+faststart', '-fs', String(VIDEO_BUDGET), output],
  { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let stderr = '', spawnError, timedOut = false;
  ffmpeg.stderr.setEncoding('utf8');
  ffmpeg.stderr.on('data', (part) => { stderr = (stderr + part).slice(-1500); });
  ffmpeg.stdin.on('error', () => {}); // handled by the write callback or process exit
  ffmpeg.on('error', (error) => { spawnError = error; });
  const done = new Promise((resolve) => ffmpeg.once('close', resolve));
  const timer = setTimeout(() => { timedOut = true; ffmpeg.kill('SIGKILL'); }, 480_000);
  const failed = () => {
    if (spawnError?.code === 'ENOENT') fail('ffmpeg was not found', VIDEO_HINT);
    if (timedOut) fail('asset video render timed out', 'reduce resolution, fps, or duration');
    const safe = stderr.replaceAll(dirname(output), '<render directory>').trim();
    fail('FFmpeg could not encode the asset video', VIDEO_HINT, safe ? { diagnostic: safe } : {});
  };
  try {
    try {
      for (const row of rows) {
        if (timedOut || spawnError || ffmpeg.exitCode !== null) failed();
        await feed(ffmpeg.stdin, reader.read(row));
      }
      ffmpeg.stdin.end();
    } catch (error) {
      ffmpeg.stdin.destroy();
      ffmpeg.kill('SIGKILL');
      await done;
      if (error instanceof CliError) throw error;
      if (error?.code === 'EPIPE' || error?.code === 'ERR_STREAM_DESTROYED' || timedOut || spawnError) failed();
      throw error;
    }
    if (await done !== 0) failed();
  } finally { clearTimeout(timer); }
  const result = probe(output);
  const picture = result?.streams?.find((s) => s.codec_type === 'video');
  const sound = result?.streams?.find((s) => s.codec_type === 'audio');
  const soundValid = audio ? sound?.codec_name === 'aac' && Math.abs(Number(sound.duration) * 1000 - durationMs) <= 50 : sound === undefined;
  if (!picture || picture.codec_name !== 'h264' || picture.width !== size.width || picture.height !== size.height
    || Number(picture.nb_frames) !== frames || picture.avg_frame_rate !== `${fps}/1`
    || !soundValid || result.streams.length !== (audio ? 2 : 1)) {
    fail('encoded MP4 does not match the requested frames or audio', 'reduce the resolution or duration; no output was written');
  }
  const rasterizedFrames = reader.count();
  return { rasterizedFrames, reusedFrames: frames - rasterizedFrames };
}

/** Render one scene with a fixed clock and atomically publish only a verified MP4. */
export async function renderAssetVideo({ asset, rows, destination, size, audioName, audioFile, timing, background, force }) {
  mkdirSync(dirname(destination), { recursive: true });
  const stage = mkdtempSync(join(dirname(destination), '.skac-video-'));
  let raster;
  try {
    const audio = audioFile !== undefined ? prepareAudio(fromLocalAudio(audioFile), basename(audioFile), stage, 'local')
      : audioName === undefined ? undefined : prepareAudio(asset.audio?.[audioName], audioName, stage, 'embedded');
    raster = await openAssetRaster(asset, size, { background, reuseReadback: true });
    const output = join(stage, 'scene.mp4');
    const rendering = await encode({ raster, rows, ...timing, size, audio, output });
    const bytes = statSync(output).size;
    try {
      if (force) renameSync(output, destination);
      else linkSync(output, destination);
    } catch (error) {
      if (error?.code === 'EEXIST') fail('asset video destination already exists', 'choose a new path or pass --force');
      throw error;
    }
    return { bytes, rendering, audio: audio ? { name: audioFile === undefined ? audioName : basename(audioFile), source: audioFile === undefined ? 'embedded' : 'file', codec: 'aac', sourceMs: audio.durationMs } : null };
  } finally {
    try { raster?.close(); } finally { rmSync(stage, { recursive: true, force: true }); }
  }
}

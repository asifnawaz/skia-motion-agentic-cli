import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, constants } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { parseCommands } from './args.js';
import { verifyRigContract } from './asset-rig-contract.js';
import { auditCadence, auditMotion, cadenceTimes } from './asset-motion-audit.js';
import { assetGuide, searchAssetGuides } from './asset-guide.js';
import { previewHTML, readPreviewAudioTimeline } from './asset-preview.js';
import { renderAssetVideo, videoTiming } from './asset-video.js';
import { extentKey, measureImageInk, measureTextExtents, measureTextLayout } from './asset-text-layout.js';
import { platesOf, textInPlate } from './asset-plate.js';
import { causalChain } from './asset-chain.js';
import { measureAssetFrames, renderAssetPNG, renderAssetStoryboard } from './asset-canvaskit.js';
import { aimLandings, hasAims } from './asset-land.js';
import { measureLandings, splitAuthoring, textClearance } from './asset-clear.js';
import { loadConfig } from './config.js';
import { applyDefaultFont } from './default-font.js';
import { PACKAGE_ROOT } from './docs.js';
import { assetRuntime } from './asset-runtime.js';
import { formatLabel, MIGRATIONS, migrateFile, parseFormat } from './asset-migrate.js';
import { CliError, fail } from './util.js';

const SAMPLES = {
  'canvas-loop': 'A repeating background on two keys alongside an independent foreground timeline',
  'kit-street': 'Shared 2D kit example: two rain layers and a lamp glow',
  'kit-observatory': 'Shared 2D kit example: rain and a moving beacon glow',
  'game-hud': 'Health and ammo bindings, low-health feedback, and a reload cue',
  'reward-counter': 'A real-text XP label with a landing pulse and reduced-motion rest pose',
  sprout: 'Mascot reactions with a host-controlled highlight',
  'versus-hud': 'Two fighter health and super meters, a round timer, and feathered hit flashes',
};

const USAGE = [
  'skac asset guide [topic | --search=words] (omit topic to list guides)',
  'skac asset sample [name] [output.json] (omit name to list the shipped examples)',
  'skac asset image <file.png|file.webp> [--size=<maxWidth>x<maxHeight>]',
  'skac asset resource <font.ttf|font.otf|cue.wav|cue.mp3|cue.m4a|cue.aac>',
  'skac asset check <file> [--strict] [--text-layout] [--font=slot=font.ttf] [--size=360x640] [--trace=0:2400:16] [--commands=cue@0] (also runs landings, skac/text-clear, skac/text-in-plate and skac/causal-chain)',
  'skac asset trace <file> --trace=0,250,800 --commands "health=0.2@0.1 reload@0.25"',
  'skac asset cost <file> [--trace=0:3000:16] [--commands=cue@0] [--size=360x640] [--font=slot=font.ttf] (frame time and Skia objects per frame, drawn by the app\'s own draw code)',
  'skac asset frame <file> --trace=250 [--font=slot=font.ttf] [--size=1200x240] [--out=<frame.svg|frame.png>] [--background=#FFFFFF]',
  'skac asset build <source.motion.json> [--out=<new-directory>] [--artboard=<name>] [--commands=cue@0.1] [--trace=0,200,500] [--rig-contract=<file.json>] [--require-text-layout] [--strict]',
  'skac asset audit <file> [--fps=30] [--clip=<name>] [--trace=0:1000:8] [--commands=cue@0.1] [--channel=angle] [--max-step=12] [--max-hold=100] [--strict]',
  'skac asset storyboard <file> [--clip=<name>] [--trace=0:600:100] [--commands=cue@0.1] [--size=320x180] [--columns=3] [--out=<sheet.png>] [--force]',
  'skac asset video <file.skmotion> [--duration-ms=2000] [--fps=30] [--size=720x960] [--audio=<embedded-name> | --audio-file=<local-audio> | --audio-timeline=<cues.json>] [--clip=<name> | --commands=cue@0.1] [--out=<video.mp4>] [--force]',
  'skac asset preview <file.skmotion> [--duration-ms=47000] [--artboard=<name>] [--font=slot=font.ttf] [--size=1200x240] [--audio-timeline=<cues.json>] [--out=<preview.html>] [--force]',
  'skac asset types <file> [--artboard=<name>] [--out=<bindings.d.ts>] [--force|--check]',
  'skac asset pack <file> [--format=auto|json|binary|compact] [--fonts=host] [--out=<name.skmotion>] [--force]',
  'skac asset unpack <file.skmotion> [--out=<source.motion.json>] [--force]',
  'skac asset migrate <file> [--to=<major.minor>] [--dry-run] [--out=<file>] [--force] (upgrade a file to the current format; prints the steps and changed fields)',
];

function describe(asset) {
  return {
    name: asset.name,
    schema: asset.schema,
    artboard: { width: asset.artboard.width, height: asset.artboard.height },
    channels: asset.channels,
    values: asset.machine.values ?? {},
    clips: Object.fromEntries(Object.entries(asset.clips).map(([name, clip]) => [name, clip.ms])),
    layers: asset.machine.layers.map(({ name, states }) => ({ name, states: Object.keys(states) })),
    markers: asset.markers ?? [],
    ...(asset.fontSlots && { fontSlots: asset.fontSlots }),
  };
}

function sample(name, output, cwd, force) {
  if (!name) return { ok: true, samples: SAMPLES, commands: USAGE };
  if (!Object.hasOwn(SAMPLES, name)) fail(`unknown asset sample "${name}"`, 'run skac asset sample to list the examples');
  const path = resolve(cwd, output ?? `${name}.motion.json`);
  if (!force && existsSync(path)) fail(`destination exists: ${path}`, 'pick another destination or pass --force');
  if (name === 'kit-street' || name === 'kit-observatory') {
    const build = name === 'kit-street'
      ? import('../templates/authoring-kit/street.mjs').then(({ createStreet }) => createStreet())
      : import('../templates/authoring-kit/observatory.mjs').then(({ createObservatory }) => createObservatory());
    return build.then((scene) => {
      writeOutput(path, JSON.stringify(scene, null, 2) + '\n', force);
      return { ok: true, file: path, next: [`skac asset check "${path}"`, `skac asset pack "${path}"`], guide: 'skac asset guide shared-kit' };
    });
  }
  mkdirSync(dirname(path), { recursive: true });
  copyFileSync(join(PACKAGE_ROOT, 'templates', 'assets', `${name}.json`), path, force ? 0 : constants.COPYFILE_EXCL);
  return { ok: true, file: path, next: [`skac asset check "${path}"`, `skac asset pack "${path}"`] };
}

function dimensions(value) {
  const size = /^(\d+)x(\d+)$/i.exec(value)?.slice(1).map(Number);
  return size?.every((side) => side >= 1 && side <= 4096) ? size : undefined;
}

function resizeImage(data, format, size, bounds) {
  const scale = Math.min(1, bounds[0] / size.width, bounds[1] / size.height);
  if (scale === 1) return data;
  const width = Math.max(1, Math.round(size.width * scale));
  const height = Math.max(1, Math.round(size.height * scale));
  const codec = format === 'png' ? ['-c:v', 'png', '-pix_fmt', 'rgba']
    : ['-c:v', 'libwebp', '-pix_fmt', 'bgra', '-lossless', '1'];
  const result = spawnSync('ffmpeg', [
    '-v', 'error', '-f', 'image2pipe', '-c:v', format, '-threads', '1', '-i', 'pipe:0',
    '-vf', `scale=${width}:${height}:flags=lanczos`, '-frames:v', '1', '-threads', '1',
    ...codec, '-f', 'image2pipe', 'pipe:1',
  ], { input: data, maxBuffer: 1024 * 1024, timeout: 30_000 });
  if (result.error || result.status !== 0 || !result.stdout?.length) {
    fail('could not resize the image', result.error?.code === 'ENOENT'
      ? 'install ffmpeg and put it on PATH'
      : 'use a static image, a smaller requested size, and an ffmpeg build with PNG and libwebp support');
  }
  return result.stdout;
}

function embedImage(path, requestedSize) {
  const format = extname(path).slice(1).toLowerCase();
  if (format !== 'png' && format !== 'webp') fail('expected a PNG or WebP file', 'convert the painting to PNG or WebP');
  const bounds = requestedSize === undefined ? undefined : dimensions(requestedSize);
  if (requestedSize !== undefined && !bounds) fail('invalid image size', 'use maximum dimensions from 1 to 4096, like --size=160x160');
  const limit = assetRuntime().MAX_ASSET_BYTES * 3 / 4;
  let data;
  try {
    const stat = statSync(path);
    const maxBytes = bounds ? 32 * 1024 * 1024 : limit;
    if (!stat.isFile() || stat.size > maxBytes) throw new Error(`expected a regular file up to ${maxBytes / 1024} KiB`);
    data = readFileSync(path);
  } catch (error) {
    fail(`could not embed ${path}: ${error.message}`, 'use --size to resize large artwork before embedding');
  }
  let size = assetRuntime().imageFileSize(format, data);
  if (!size || size.width < 1 || size.height < 1 || size.width * size.height > 16 * 1024 * 1024) {
    fail('invalid embedded image header or dimensions', 'use a static PNG or WebP up to 16 Mi pixels');
  }
  if (bounds) {
    data = resizeImage(data, format, size, bounds);
    size = assetRuntime().imageFileSize(format, data);
  }
  if (!size || size.width > 4096 || size.height > 4096 || data.length > limit) {
    fail('image exceeds embedded image limits', 'use smaller dimensions with --size or convert to WebP');
  }
  const uri = `data:image/${format};base64,${data.toString('base64')}`;
  return { ok: true, bytes: data.length, ...size, rgbaBytes: size.width * size.height * 4, uri };
}

/**
 * The runtime reads a newer minor leniently, skipping what it does not know, so an app keeps playing a file from a newer exporter.
 * The CLI authors and checks files, so it refuses one it cannot fully read.
 */
function newerThanCLI(file) {
  const { ASSET_FORMAT, assetMinor } = assetRuntime();
  if (assetMinor(file) > ASSET_FORMAT.minor) {
    try {
      fail(`this file is format ${ASSET_FORMAT.major}.${assetMinor(file)}, newer than this skac reads (${ASSET_FORMAT.major}.${ASSET_FORMAT.minor})`,
        'update skia-motion-agentic-cli to check or edit it; apps on an older runtime still play it, without what is new');
    } catch (error) {
      error.newerFormat = true;
      throw error;
    }
  }
}

/** Read a file raw, without validation, so a file of an older format can be upgraded. Embedded resources come back as data URIs. */
function readRaw(path) {
  let bytes;
  try {
    bytes = readFileSync(path);
  } catch {
    fail(`cannot read ${path}`, 'pass a JSON source or a .skmotion file');
  }
  const runtime = assetRuntime();
  try {
    if (runtime.isBinaryAsset(bytes)) {
      const decoded = runtime.decodeBinaryAsset(bytes, JSON.parse);
      return { file: runtime.mapFileResources(decoded, (resource) => runtime.resourceDataUri(resource)), format: 'binary' };
    }
    return { file: JSON.parse(bytes.toString('utf8')), format: 'json' };
  } catch (error) {
    fail(error.message, 'pass a skac.asset or skac.bundle JSON source or a .skmotion file', { file: path });
  }
}

function migrateAsset(input, flags, cwd) {
  const path = resolve(cwd, input);
  const runtime = assetRuntime();
  const target = flags.to === undefined ? runtime.ASSET_FORMAT : parseFormat(flags.to);
  if (!target) fail('invalid --to format', 'use major.minor, like --to=1.0');
  const raw = readRaw(path);
  let result;
  try {
    result = migrateFile(raw.file, { target, registry: MIGRATIONS });
  } catch (error) {
    fail(error.message, 'see skac asset guide migrate', { file: path });
  }
  const base = { ok: true, file: path, from: result.from, to: result.to, steps: result.steps };
  if (!result.steps.length) {
    return { ...base, current: true, changes: [], next: `format ${formatLabel(target)} is current: nothing to migrate` };
  }
  // The input's bytes decide its format, whatever its name: a binary container, packed JSON (.skmotion) or a JSON source.
  const binary = raw.format === 'binary';
  const packed = binary || extname(path).toLowerCase() === '.skmotion';
  const text = binary ? undefined : JSON.stringify(result.file, null, packed ? undefined : 2);
  let data;
  try {
    if (binary) {
      ({ data } = runtime.encodeBinaryAsset(result.file, (value) => Buffer.from(value, 'utf8'), runtime.MAX_ASSET_BYTES));
      runtime.parseAssetFile(data);
    } else if (packed) runtime.parseAssetFile(text);
    else runtime.parseAssetSource(splitAuthoring(text).text);
  } catch (error) {
    fail(`the migrated file does not validate: ${error.message}`, 'report this with the file to the skia-motion maintainers', { file: path });
  }
  if (flags['dry-run']) return { ...base, changes: result.changes, dryRun: true, next: 'run again without --dry-run to write the migrated file' };
  const stem = input.replace(/(?:\.motion)?\.json$|\.skmotion$/i, '');
  const destination = resolve(cwd, flags.out ?? `${stem}.migrated${packed ? '.skmotion' : '.motion.json'}`);
  if (destination === path) fail('migrate output is the same file', 'write to a new file with --out, compare, then replace');
  writeOutput(destination, binary ? data : `${text}\n`, flags.force);
  return {
    ...base, out: destination, changes: result.changes,
    next: `skac asset check ${destination}, then compare skac asset frame on both files at the same times before replacing the app's file`,
  };
}

function readAsset(path, authoring, inputBytes) {
  let bytes;
  try {
    bytes = inputBytes ?? readFileSync(path);
  } catch {
    fail(`cannot read ${path}`, 'pass a JSON source or a .skmotion file');
  }
  try {
    const runtime = assetRuntime();
    if (runtime.isBinaryAsset(bytes)) {
      const file = runtime.parseAssetFile(bytes);
      newerThanCLI(file);
      return { file, source: bytes, binary: true, boards: new Map() };
    }
    const packed = extname(path).toLowerCase() === '.skmotion';
    // Node ids, landings and allowOverlap are authoring-only: asset check reads them and the runtime never sees them.
    const { text: source, boards } = packed ? { text: bytes.toString('utf8'), boards: new Map() } : splitAuthoring(bytes.toString('utf8'));
    const file = authoring && !packed ? runtime.parseAssetSource(source) : runtime.parseAssetFile(source);
    newerThanCLI(file);
    return { file, source, boards, aims: hasAims(boards), authoring: authoring && !packed };
  } catch (error) {
    if (error.newerFormat) throw error;
    fail(error.message, 'see skac asset sample for an example of skac.asset/1', { file: path });
  }
}

/**
 * Write the end keys of landings marked aim: true, measuring ink as asset check does (text laid out with the asset's fonts and host slots,
 * images by alpha), so every command (check, trace, frame, pack) sees the aimed flight.
 */
async function aimSource(read, path, flags, cwd) {
  const runtime = assetRuntime();
  const asset = runtime.selectArtboard(read.file);
  const visual = applyDefaultFont(asset);
  const values = Object.fromEntries(Object.entries(asset.machine.values ?? {}).map(([name, value]) => [name, value.default]));
  const fonts = runtime.resolveAssetFonts(visual, readFontOverrides(asset, flags.font, cwd));
  const [extents, ink] = await Promise.all([
    measureTextExtents(fonts, runtime.assetTextSamples(visual, [{ t_ms: 0, values, channels: asset.channels }])),
    measureImageInk(visual.images, visual.imageSlots),
  ]);
  try {
    const { text, aimed } = aimLandings(runtime, read.source, read.boards, {
      visual: applyDefaultFont, missing: fonts.missing,
      textExtent: (node, _where, text) => extents.get(extentKey(runtime.rollTextStyle(node), text)) ?? runtime.declaredText(node),
      imageInk: (image) => ink.get(image),
    });
    const file = read.authoring ? runtime.parseAssetSource(text) : runtime.parseAssetFile(text);
    return { ...read, file, source: text, aimed };
  } catch (error) {
    if (error instanceof CliError) throw error;
    fail(error.message, 'see skac asset guide landings', { file: path });
  }
}

function jsonAssetSize(file, indent = 0) {
  const sizeBreakdown = { scene: 0, images: 0, fonts: 0, audio: 0 };
  const metadata = assetRuntime().mapFileResources(file, (uri, kind) => {
    sizeBreakdown[kind] += uri.length;
    return '';
  });
  sizeBreakdown.scene = Buffer.byteLength(JSON.stringify(metadata, null, indent));
  const bytes = Object.values(sizeBreakdown).reduce((sum, value) => sum + value, 0);
  return { bytes, sizeBreakdown };
}

function embedResource(path, limit = Math.floor(assetRuntime().MAX_ASSET_BYTES * 0.75) - 32) {
  const types = {
    '.ttf': 'font/ttf', '.otf': 'font/otf', '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  };
  const type = types[extname(path).toLowerCase()];
  if (!type) fail('unsupported resource type', 'use a TTF or OTF font, or a WAV, MP3, M4A or AAC sound');
  let bytes;
  try {
    const stat = statSync(path);
    if (!stat.isFile() || stat.size < 1 || stat.size > limit) throw new Error(`expected a regular file from 1 to ${limit} bytes`);
    bytes = readFileSync(path);
  } catch (error) {
    fail(`could not embed ${path}: ${error.message}`, 'pass a small font or audio clip');
  }
  if (bytes.length < 1 || bytes.length > limit) fail('resource size changed while reading', 'retry with a stable source file');
  if (type.startsWith('font/') && !assetRuntime().hasFontHeader(bytes)) {
    fail('invalid TTF or OTF font header', 'use a valid font file');
  }
  return { ok: true, bytes: bytes.length, uri: `data:${type};base64,${bytes.toString('base64')}` };
}

function readFontOverrides(asset, entries = [], cwd) {
  if (!entries.length) return {};
  const overrides = new Map();
  const files = new Map();
  let total = 0;
  const limit = 16 * 1024 * 1024;
  for (const entry of entries) {
    const separator = entry.indexOf('=');
    const name = entry.slice(0, separator);
    if (separator < 1 || !entry.slice(separator + 1)) fail('invalid --font mapping', 'use --font=slot=path/to/font.ttf');
    if (!Object.hasOwn(asset.fontSlots ?? {}, name)) fail(`unknown font slot "${name}"`, 'run asset check to list the declared font slots');
    if (overrides.has(name)) fail(`duplicate --font mapping for "${name}"`, 'supply one local file per font slot');
    const path = resolve(cwd, entry.slice(separator + 1));
    if (!['.ttf', '.otf'].includes(extname(path).toLowerCase())) fail('expected a TTF or OTF font', 'pass --font=slot=path/to/font.ttf');
    let font = files.get(path);
    if (!font) {
      font = embedResource(path, limit - total);
      files.set(path, font);
      total += font.bytes;
    }
    overrides.set(name, font.uri);
  }
  return Object.fromEntries(overrides);
}

/**
 * The fonts a frame or preview draws with. A slot with no --font draws in the default face, as the app draws a slot the host does not
 * pass, and the result warns font-slot-fallback naming it.
 */
function svgTextWarnings(asset, warnings) {
  if (!assetRuntime().assetTextNodes(asset.artboard.nodes).length) return warnings;
  return [...warnings, {
    code: 'svg-text-approximate',
    message: 'SVG text is single-line and may clip at the node width. It does not render paragraph word marks.',
    fix: 'Verify text with asset frame --out=frame.png or asset storyboard, and use asset check --text-layout for paragraph and overlap diagnostics.',
  }];
}

function previewFonts({ fonts, missing }) {
  const warnings = missing.length ? [{
    code: 'font-slot-fallback', slots: missing,
    error: `font slots ${missing.join(', ')} have no face here, so their text is drawn in the default face, as the app draws a slot the host does not pass`,
    hint: 'supply --font=slot=path/to/font.ttf for each slot to see its own face',
  }] : [];
  return { fonts, warnings };
}

function traceTimes(spec) {
  const range = /^(\d+):(\d+):(\d+)$/.exec(spec.trim());
  if (range) {
    const [, first, last, increment] = range.map(Number);
    const count = Math.ceil((last - first) / increment) + 1;
    if (Number.isSafeInteger(increment) && increment > 0 && first <= last && last <= 60000 && count <= 500) {
      return Array.from({ length: count }, (_, i) => Math.min(last, first + i * increment));
    }
  } else {
    const tokens = spec.split(',');
    if (tokens.length <= 500 && tokens.every((t) => /^\d+(\.\d+)?$/.test(t.trim()) && Number(t) <= 60000)) {
      return tokens.map(Number);
    }
  }
  fail('invalid asset trace times', 'use up to 500 times in ms from 0 to 60000, comma-separated or as start:end:step');
}

function traceViewport(size) {
  if (size === undefined) return;
  const sides = dimensions(size);
  if (!sides) fail('invalid viewport size', 'use two dimensions from 1 to 4096, like --size=360x640');
  return { width: sides[0], height: sides[1] };
}

function trace(asset, flags, viewport = traceViewport(flags.size)) {
  const times = traceTimes(flags.trace ?? '0');
  const cmd = flags.commands ? parseCommands(flags.commands) : { events: [], captures: [] };
  if (cmd.captures.length) fail('asset trace does not take screenshots', 'remove screenshot commands and pass times with --trace');
  if (cmd.events.length > 1000 || cmd.events.some(({ at }) => !Number.isFinite(at) || at > 60)) {
    fail('invalid asset trace event times', 'use up to 1000 events, between 0 and 60 seconds');
  }
  try {
    return assetRuntime().traceAsset(asset, times, cmd.events, Boolean(flags.reduced), viewport);
  } catch (error) {
    fail(error.message, 'run skac asset check <file> to inspect supported inputs');
  }
}

function auditEnd(longest, commands) {
  const events = commands ? parseCommands(commands).events : [];
  const cue = events.reduce((last, { at }) => Math.max(last, at * 1000), 0);
  return Math.min(60000, Math.max(1000, Math.ceil(cue + longest)));
}

function namedClip(asset, flags) {
  if (flags.clip === undefined) return undefined;
  if (!Object.hasOwn(asset.clips, flags.clip)) fail(`unknown asset clip "${flags.clip}"`, 'use asset check to list clip names');
  if (flags.commands) fail('named clip and machine commands are alternatives', 'remove --clip to replay machine inputs');
  return assetRuntime().assetClips(asset)[flags.clip];
}

function sampleClip(asset, clip, flags, times) {
  const values = Object.fromEntries(Object.entries(asset.machine.values ?? {}).map(([name, def]) => [name, def.default]));
  return times.map((t_ms) => ({
    t_ms, states: { clip: flags.clip }, values, markers: [],
    channels: { ...asset.channels, ...clip.play(flags.reduced ? clip.reducedAt ?? clip.ms : t_ms).channels },
  }));
}

function cadenceAuditFor(asset, flags, startMs, endMs, rate, selected) {
  const intervals = cadenceTimes(startMs, endMs, rate);
  const stamps = [...new Set(intervals.flat())];
  const samples = stamps.length ? (selected ? sampleClip(asset, selected, flags, stamps)
    : trace(asset, { ...flags, trace: stamps.join(',') })) : [];
  const byTime = new Map(samples.map(row => [row.t_ms, row]));
  return {
    ...auditCadence(asset.artboard.nodes, intervals.map(([a,b]) => [byTime.get(a),byTime.get(b)]), rate),
    mode: selected ? 'clip' : 'machine',
    note: 'Advisory translation continuity at sampled authored frames. Not device pacing, loop-wrap validation, or a quality certificate.',
  };
}

function writeOutput(path, content, force) {
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content, { flag: force ? 'w' : 'wx' });
  } catch (error) {
    fail(`cannot write ${path}`, error.code === 'EEXIST' ? 'pick another destination or pass --force' : error.message);
  }
}

function bindingsDeclaration(asset) {
  const values = Object.entries(asset.machine.values ?? {}).map(([name, { type, options, bind }]) => {
    const fields = [`readonly type: ${JSON.stringify(type)}`];
    if (options) fields.push(`readonly options: readonly ${JSON.stringify(options)}`);
    if (bind) fields.push(`readonly bind: ${JSON.stringify(bind)}`);
    return `    readonly ${JSON.stringify(name)}: { ${fields.join('; ')} };`;
  });
  const markers = (asset.markers ?? []).map(({ name }) => JSON.stringify(name)).join(' | ') || 'never';
  return [
    '// Generated by skac asset types.',
    'export interface Bindings {',
    '  readonly values: {',
    ...values,
    '  };',
    `  readonly markers: ${markers};`,
    '}',
    '',
  ].join('\n');
}

function packArtboard(asset) {
  const used = assetRuntime().usedAssetImages(asset.artboard.nodes);
  for (const fallback of Object.values(asset.imageSlots ?? {})) used.add(fallback);
  const images = used.size ? Object.fromEntries(Object.entries(asset.images).filter(([name]) => used.has(name))) : undefined;
  return { ...asset, images };
}

function removeEmbeddedFonts(file) {
  const { fonts, fontLicenses, fontSlots, ...rest } = file;
  return { ...rest, ...(fontSlots && { fontSlots: Object.fromEntries(Object.keys(fontSlots).map((name) => [name, {}])) }) };
}

function packHostFonts(file) {
  const runtime = assetRuntime();
  const bundle = file.schema === 'skac.bundle/1';
  for (const artboard of bundle ? Object.keys(file.artboards) : [undefined]) {
    const board = runtime.selectArtboard(file, artboard);
    for (const { node, where } of runtime.assetTextNodes(board.artboard.nodes)) {
      const embedded = node.fonts?.find((name) => !Object.hasOwn(board.fontSlots ?? {}, name));
      if (!node.fonts || embedded) {
        const field = artboard ? `artboards.${artboard}.${where}.fonts` : `${where}.fonts`;
        fail(`${field}: host export would remove the ${embedded ?? 'default'} font`,
          'reference a declared font slot, or use fonts: [] for the platform font', { where: field, ...(embedded && { font: embedded }) });
      }
    }
  }
  return bundle ? {
    ...removeEmbeddedFonts(file),
    artboards: Object.fromEntries(Object.entries(file.artboards).map(([name, board]) => [name, removeEmbeddedFonts(board)])),
  } : removeEmbeddedFonts(file);
}

/**
 * The placement rules' severities. A rule set in skia-motion.json ("rules": { "skac/text-clear": "error" }) has that severity. Otherwise
 * the two text rules warn, and are errors under --strict or an asset's "checks": "strict"; causal-chain, which runs only on an authored
 * chain, is an error.
 */
function placementSeverities(cwd, strict) {
  const { rules, configPath } = loadConfig(cwd);
  const text = strict ? 'error' : 'warn';
  const defaults = { 'skac/text-clear': text, 'skac/text-in-plate': text, 'skac/causal-chain': 'error' };
  return Object.fromEntries(Object.keys(defaults).map((id) => {
    const severity = rules[id] ?? defaults[id];
    if (!['error', 'warn', 'off'].includes(severity)) fail(`rules["${id}"] in ${configPath} is ${JSON.stringify(severity)}`, 'use error, warn or off');
    return [id, severity];
  }));
}

/**
 * The trace the placement checks read when no --trace is given: from 0 to 300 ms past the longest clip after the last command, at most
 * 500 samples, plus the exact time of every landing given in ms.
 */
function placementTimes(asset, flags, landings = []) {
  if (flags.trace) return flags.trace;
  const longest = Math.max(0, ...Object.values(asset.clips).map(({ ms }) => ms));
  const events = flags.commands ? parseCommands(flags.commands).events : [];
  const after = Math.max(0, ...events.map(({ at }) => at * 1000));
  const span = Math.min(60000, Math.ceil(after + longest + 300));
  const exact = landings.map(({ at }) => at).filter((at) => typeof at === 'number' && at <= 60000);
  const step = Math.max(16, Math.ceil(span / (499 - exact.length)));
  const times = new Set(exact);
  for (let t = 0; t < span; t += step) times.add(t);
  times.add(span);
  return [...times].sort((a, b) => a - b).join(',');
}

/** A rolling number warns once that it needs a runtime that knows `roll`, and once per pair of values it cannot roll (it cuts at 0.5). */
function rollWarnings(runtime, visual, rows) {
  const warnings = [];
  const rowsIn = (nodes, parent) => nodes.forEach((node, index) => {
    if (node.kind !== 'group') return;
    const where = `${parent}[${index}]`;
    if (node.row) {
      warnings.push({ code: 'row-runtime', where: `${where}.row`, error: 'a row needs a skia-motion-runtime release that knows row', hint: 'upgrade the app\'s runtime with this asset; older runtimes reject the file' });
      warnings.push({ code: 'row-approx', where: `${where}.row`, error: 'on react-native-skia before 3.10.2, and on React Native Web, the app places a row by its text\'s advances and cap height (no SkParagraph.extendedVisit), so it can sit up to a few points from what check measures', hint: 'ship on react-native-skia 3.10.2 or later for the measured placement' });
    }
    if (node.row?.wrap) warnings.push({ code: 'row-wrap-runtime', where: `${where}.row.wrap`, error: 'wrapped rows are not supported by runtime 4.0.0', hint: 'ship a runtime that supports row.wrap; check a packed PNG with the real fonts' });
    if (node.repeat) {
      warnings.push({ code: 'repeat-runtime', where: `${where}.repeat`, error: 'repeat groups are not supported by runtime 4.0.0', hint: 'ship a runtime that supports repeat; replay count values in packed PNG frames' });
      if (rows.some(({ values }) => Number(values[node.repeat.count.value]) >= 65) && node.repeat.max >= 65) {
        warnings.push({ code: 'repeat-envelope', where: `${where}.repeat`, error: 'a sampled grid exceeds 64 copies: bounds use the grid envelope, not individual ink boxes', hint: 'inspect a PNG at that count and profile on the device' });
      }
    }
    rowsIn(node.children, `${where}.children`);
  });
  rowsIn(visual.artboard.nodes, 'artboard.nodes');
  for (const { node, where } of runtime.assetTextNodes(visual.artboard.nodes)) {
    if (!node.roll) continue;
    warnings.push({ code: 'roll-runtime', where: `${where}.roll`, error: 'a rolling number needs a skia-motion-runtime release that knows roll (after 3.3.1)', hint: 'upgrade the app\'s runtime with this asset; older runtimes reject the file' });
    const seen = new Set();
    for (const { values } of rows) {
      const from = values[node.roll.from];
      const to = values[node.text.value];
      if (typeof from !== 'string' || typeof to !== 'string' || seen.has(`${from}|${to}`)) continue;
      seen.add(`${from}|${to}`);
      if (!runtime.rollFrame(from, to, 0.5)) {
        warnings.push({ code: 'roll-cut', where: `${where}.roll`, error: `"${from}" to "${to}" cannot roll: each must be one run of digits with the same prefix, suffix and digit system; it cuts at half way`, hint: 'drop inner separators ("1250", not "1,250") or roll only the digits and draw the rest as its own text' });
      }
    }
  }
  return warnings;
}

/**
 * Landings and skac/text-clear over one trace. Every node's drawn box comes from the same pose the player draws. Text takes its laid-out
 * ink from `extents` (laid out with the asset's fonts, host slots via --font) and otherwise the box it declares; `textBoxes` counts which.
 */
function placement(runtime, visual, rows, viewport, { extents, imageInk }, authored, severities, path, chained, strictLayout) {
  const severity = severities['skac/text-clear'];
  const sources = { layout: 0, declared: 0 };
  const seen = new Set();
  const fellBack = new Map();
  const extent = (node, where, text) => {
    const key = extentKey(runtime.rollTextStyle(node), text);
    const found = extents.get(key) ?? runtime.declaredText(node);
    if (!seen.has(`${where}|${text}`)) {
      seen.add(`${where}|${text}`);
      sources[found.source]++;
      const unresolved = extents.fallbacks?.get(key);
      if (unresolved && !fellBack.has(where)) fellBack.set(where, { text, unresolved });
    }
    return found;
  };
  const placed = rows.map((row) => ({
    t_ms: row.t_ms, states: row.states, markers: row.markers, channels: row.channels, entries: runtime.assetInkBoxes(visual, row.channels, row.values, extent, viewport, (image) => imageInk.get(image)),
  }));
  const ids = authored?.ids ?? new Map();
  const names = new Map([...ids].map(([id, where]) => [where, id]));
  const found = { samples: rows.length, warnings: rollWarnings(runtime, visual, rows) };
  const budgets = new Map();
  const problems = [...chained.problems];
  for (const { t_ms, entries } of placed) for (const [where, { rowBudget }] of entries) if (rowBudget) {
    const old = budgets.get(where);
    if (!old || old.lines < rowBudget.lines) budgets.set(where, { where, t_ms, ...rowBudget, overflow: rowBudget.lines > rowBudget.maxLines });
  }
  if (budgets.size) {
    found.rowWrap = [...budgets.values()];
    for (const item of found.rowWrap) if (item.overflow) {
      const finding = { code: 'row-wrap-line-budget', ...item,
        error: `wrapped row needs ${item.lines} lines, over its ${item.maxLines}-line budget at ${item.t_ms} ms`,
        hint: 'give the row more width, shorten or page by meaningful segments, then inspect the packed PNG; overflow is not clipped' };
      if (strictLayout) problems.push({ check: 'row-wrap-line-budget', ...finding });
      else found.warnings.push(finding);
    }
  }
  for (const [where, { text, unresolved }] of fellBack) {
    const characters = unresolved.map((code) => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`).join(', ');
    found.warnings.push({ code: 'text-layout-fallback', where, ...(names.has(where) && { id: names.get(where) }), text,
      error: `"${text}" has characters its fonts lack (${characters}), so check judges its declared box while the phone draws them in a fallback font`,
      hint: 'add a font with those characters to the text\'s fonts, or draw them as an image' });
  }
  if (authored?.landings.length) {
    found.landings = measureLandings(placed, authored.landings, ids, names, visual);
    for (const landing of found.landings) if (landing.problem) problems.push({ check: 'skac/landing', error: landing.problem, hint: landing.hint });
  }
  if (severity !== 'off') {
    const reacts = (found.landings ?? []).filter(({ t_ms }) => t_ms !== undefined).map(({ target, t_ms }) => ({ where: ids.get(target), from: t_ms }));
    const { isPlate, icons } = platesOf(visual, { ids, declared: new Map(authored?.plates ?? []) });
    const { errors, warnings, textOverlap } = textClearance(placed, { ids, names, severity, reacts, isPlate, icons, allow: [
      ...(authored?.allowOverlap ?? []),
      // A landing says its node belongs on its target.
      ...(authored?.landings ?? []).map(({ node, target }) => ({ nodes: [node, target], reason: 'the landing target' })),
    ] });
    found.textClear = { severity, textBoxes: sources, textOverlap, errors: errors.length, warnings: warnings.length };
    found.warnings.push(...warnings);
    for (const error of errors) problems.push({ check: 'skac/text-clear', ...error });
  }
  if (severities['skac/text-in-plate'] !== 'off') {
    const plates = new Map([...(authored?.plates ?? [])].map(([where, id]) => [where, id]));
    const { errors, warnings, unmeasured } = textInPlate(placed, { asset: visual, ids, names, declared: plates, severity: severities['skac/text-in-plate'] });
    found.textInPlate = { severity: severities['skac/text-in-plate'], errors: errors.length, warnings: warnings.length, unmeasured };
    found.warnings.push(...warnings);
    for (const error of errors) problems.push({ check: 'skac/text-in-plate', ...error });
  }
  if (problems.length) {
    const more = problems.length > 3 ? `; and ${problems.length - 3} more (see problems)` : '';
    fail(problems.slice(0, 3).map(({ error }) => error).join('; ') + more, problems[0].hint, { file: path, problems, ...found, ...(chained.summary && { chain: chained.summary }) });
  }
  return found;
}

export function assetCommand(args, flags, cwd) {
  const [action, input, output] = args;
  if (!action) return { ok: true, commands: USAGE, schema: 'skac.asset/1', next: 'skac asset guide' };
  if (flags['require-text-layout'] && action !== 'build') fail('--require-text-layout is for asset build', 'run skac asset build <file> --require-text-layout');
  if ((flags['rig-contract'] !== undefined || flags['require-rig']) && action !== 'build') fail('--rig-contract and --require-rig are for asset build', 'run skac asset build <file> --rig-contract=rig.json');
  if (flags['audio-timeline'] !== undefined && !['preview', 'video'].includes(action)) {
    fail('--audio-timeline is for asset preview or video', 'run skac asset preview <file> --audio-timeline=cues.json, or export with a named embedded resource');
  }
  if ((flags.audio !== undefined || flags['audio-file'] !== undefined) && action !== 'video') {
    fail('--audio, --audio-file and --duration-ms are for asset video', 'run skac asset video <file> --duration-ms=2000');
  }
  if (flags['duration-ms'] !== undefined && !['video', 'preview'].includes(action)) {
    fail('--duration-ms is for asset video or preview', 'run skac asset preview <file> --duration-ms=2000');
  }
  if (flags['text-layout'] && !['check', 'build'].includes(action)) fail('--text-layout is for asset check', 'run skac asset check <file> --text-layout');
  if (flags.strict && !['check', 'audit', 'build'].includes(action)) fail('--strict is for asset check or audit', 'run skac asset check <file> --strict');
  if (flags.fonts !== undefined && !['pack', 'build'].includes(action)) {
    fail('--fonts=host is for asset pack', 'use it to omit embedded fonts from an asset that uses font slots');
  }
  if (flags.fonts !== undefined && flags.fonts !== 'host') fail('unknown font export option', 'use --fonts=host or omit --fonts to keep the authored fallbacks');
  if (flags.font?.length && !['preview', 'frame', 'storyboard', 'audit', 'build', 'cost', 'check', 'pack', 'trace', 'video'].includes(action)) {
    fail('--font is not supported by this asset command', 'supply --font=slot=path/to/font.ttf');
  }
  if (action === 'sample') return sample(input, output, cwd, flags.force);
  if (action === 'guide' && !output) {
    if (flags.search !== undefined) {
      if (input || typeof flags.search !== 'string' || !flags.search.trim()) {
        fail('use a guide topic or search terms, not both', 'run skac asset guide --search="video export"');
      }
      return searchAssetGuides(flags.search);
    }
    const guide = assetGuide(input);
    if (!guide) fail(`unknown asset guide "${input}"`, 'run skac asset guide to list topics');
    return guide;
  }
  if (action === 'image' && input && !output) return embedImage(resolve(cwd, input), flags.size);
  if (action === 'resource' && input && !output) return embedResource(resolve(cwd, input));
  if (action === 'migrate' && input && !output) return migrateAsset(input, flags, cwd);
  if (!['check', 'trace', 'frame', 'storyboard', 'audit', 'build', 'cost', 'pack', 'unpack', 'types', 'preview', 'video'].includes(action) || !input || output) {
    fail('invalid asset command', 'run skac asset for the command list');
  }
  const path = resolve(cwd, input);
  if (action === 'build') return buildAsset(input, path, flags, cwd);
  const read = readAsset(path, action === 'pack' || action === 'check');
  return read.aims ? aimSource(read, path, flags, cwd).then((aimed) => assetAction(action, input, path, flags, cwd, aimed)) : assetAction(action, input, path, flags, cwd, read);
}

/** Check named-clip contact independently of machine entry. An idle replay cannot prove a moving joint stays attached. */
function buildClipAttachments(board, flags, path) {
  if (!board.attachments?.length) return { clips: 0, samples: 0, maxGap: 0 };
  const runtime = assetRuntime();
  const selected = flags.clip === undefined ? Object.entries(runtime.assetClips(board)) : [[flags.clip, namedClip(board, flags)]];
  if (selected.length > 64) fail('too many clips for one rig contact check', 'verify named clips separately with --clip');
  const viewport = traceViewport(flags.size) ?? board.artboard;
  let samples = 0;
  let maxGap = 0;
  for (const [clipName, clip] of selected) {
    const end = Math.ceil(clip.ms);
    const step = Math.max(8, Math.ceil(end / 400));
    const times = end ? traceTimes(`0:${end}:${step}`) : [0];
    const rows = times.map((t_ms) => ({
      t_ms, points: runtime.assetPoints(board, { ...board.channels, ...clip.play(t_ms).channels }, viewport),
    }));
    samples += rows.length;
    const contacts = runtime.measureAttachments(board.attachments, rows);
    for (const contact of contacts) {
      maxGap = Math.max(maxGap, contact.distance);
      if (contact.distance <= contact.maxDistance) continue;
      const { from, to, t_ms: at, distance, maxDistance } = contact;
      const frames = [...new Set([Math.max(0, at - 32), at, Math.min(end, at + 32)])].join(',');
      const outArgs = flags.artboard ? [`--artboard=${flags.artboard}`] : [];
      if (flags.size) outArgs.push(`--size=${flags.size}`);
      fail(`rig contact ${from} → ${to} separates in clip "${clipName}" at ${at} ms`,
        'check the cut, mirrored joint and parent pivot before trying to hide the gap with extra keyframes', {
          clip: clipName, contact: { from, to, t_ms: at, distance, maxDistance },
          inspectArgv: ['skac', 'asset', 'storyboard', path, `--clip=${clipName}`, `--trace=${frames}`, ...outArgs],
        });
    }
  }
  return { clips: selected.length, samples, maxGap };
}

const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

async function buildAsset(input, path, flags, cwd) {
  if (extname(path).toLowerCase() !== '.json') fail('asset build takes an editable JSON source', 'unpack a .skmotion file first if it needs changes');
  const stem = basename(input).replace(/(?:\.motion)?\.json$/i, '');
  const sidecar = join(dirname(path), `${stem}.rig.json`);
  const rigContract = flags['rig-contract'] === undefined ? (existsSync(sidecar) ? sidecar : undefined) : resolve(cwd, flags['rig-contract']);
  if (flags['require-rig'] && !rigContract) fail('asset build requires a rig contract', 'supply --rig-contract or save a <name>.rig.json sidecar', { phase: 'rig-contract', published: false });
  const destination = resolve(cwd, flags.out ?? join('skia-motion-out', `${stem}.verified`));
  if (flags.force) fail('asset build does not replace a previous receipt', 'choose a new --out directory');
  if (existsSync(destination)) fail(`destination exists: ${destination}`, 'choose a new --out directory');
  let phase = 'source';
  let stage;
  try {
    const sourceInfo = statSync(path);
    if (!sourceInfo.isFile() || sourceInfo.size > assetRuntime().MAX_ASSET_SOURCE_BYTES) {
      fail('expected a regular JSON file within the source size limit', 'choose a smaller .motion.json source');
    }
    const bytes = readFileSync(path);
    const sourceHash = createHash('sha256').update(bytes).digest('hex');
    const read = readAsset(path, true, bytes);
    const snapshot = read.aims ? await aimSource(read, path, flags, cwd) : read;
    const board = assetRuntime().selectArtboard(snapshot.file, flags.artboard);
    const longest = Math.max(0, ...Object.values(board.clips).map((clip) => clip.ms));
    const checkEnd = auditEnd(longest, flags.commands);
    const dense = `0:${checkEnd}:${Math.max(8, Math.ceil(checkEnd / 400))}`;
    phase = 'check';
    const check = await assetAction('check', input, path, { ...flags, trace: dense }, cwd, snapshot);
    phase = 'rig-contact';
    const rigContacts = buildClipAttachments(board, flags, path);
    phase = 'audit';
    // Use the dense diagnostic cadence unless explicitly auditing a scripted replay.
    const audit = await assetAction('audit', input, path, { ...flags, trace: undefined, fps: flags.fps ?? '30' }, cwd, snapshot);
    phase = 'pack';
    mkdirSync(dirname(destination), { recursive: true });
    stage = mkdtempSync(join(dirname(destination), '.skac-build-'));
    const packed = join(stage, 'asset.skmotion');
    const sheet = join(stage, 'storyboard.png');
    const pack = await assetAction('pack', input, path, { ...flags, out: packed, format: flags.format ?? 'auto', autoFallback: 'binary' }, cwd, snapshot);
    const packedSource = readAsset(packed, false);
    let textLayout;
    if (flags['require-text-layout']) {
      phase = 'text-layout';
      const text = await assetAction('check', packed, packed, { ...flags, 'text-layout': true, trace: dense }, cwd, packedSource);
      textLayout = text.textLayout;
      const findings = text.warnings.filter(({ code }) => code === 'text-layout-unavailable' || code === 'text-overflow');
      if (!textLayout.measured || textLayout.unmeasured || textLayout.overflow) {
        const first = findings[0];
        const problems = findings.slice(0, 12).map(({ code, where, t_ms, reason, slots, error, hint }) =>
          ({ code, where, t_ms, ...(reason && { reason }), ...(slots && { slots }), error, hint }));
        fail(first ? `required text layout failed at ${first.where} (${first.t_ms} ms): ${first.error}`
          : 'required text layout found no eligible labels', first?.hint ?? 'use this option on artboards that must contain measurable text',
          { textLayout, problems, hiddenFindings: Math.max(0, findings.length - problems.length) });
      }
    }
    let rig;
    if (rigContract) {
      phase = 'rig-contract';
      const runtime = assetRuntime();
      const shipped = runtime.selectArtboard(packedSource.file, flags.artboard);
      const { fonts, missing } = runtime.resolveAssetFonts(shipped, readFontOverrides(shipped, flags.font, cwd));
      if (missing.length || Object.keys(shipped.imageSlots ?? {}).length) {
        fail('rig contract needs the packed artwork and fonts to be available',
          'embed rig images and supply every host font slot with --font');
      }
      const [pose] = trace(shipped, { trace: '0', commands: undefined, reduced: false }, shipped.artboard);
      rig = await verifyRigContract({ ...shipped, fonts }, rigContract, pose, { artboard: flags.artboard, input: path });
    }
    phase = 'storyboard';
    // Render the actual packed bytes rather than the source, so the receipt verifies what ships.
    const paint = await assetAction('storyboard', packed, packed, { ...flags, out: sheet }, cwd, packedSource);
    phase = 'publish';
    if (sha256(path) !== sourceHash) fail('source changed during the build', 're-run the build against the current source');
    const receipt = {
      schema: 'skac.receipt/1', name: check.name, source: { path, sha256: sourceHash },
      ...(paint.selectedArtboard && { artboard: paint.selectedArtboard }),
      checks: { warnings: check.warnings?.length ?? 0, budgetFindings: audit.findings.length, rigContacts, visualReview: 'not automatically scored' },
      ...(rig && { rig }), ...(textLayout && { textLayout }), ...(check.chain && { causalChain: check.chain }),
      timing: { suspects: audit.suspects.map(({ inspectArgv, ...finding }) => finding), ...(audit.cadence && { cadence: audit.cadence }) },
      artifacts: {
        pack: { name: 'asset.skmotion', bytes: pack.bytes, sha256: sha256(packed), ...(pack.requiresCompactReader && { format: pack.format, trackSavingsBytes: pack.trackSavingsBytes, requiresCompactReader: true }) },
        storyboard: { name: 'storyboard.png', sha256: sha256(sheet), frames: paint.tiles.length },
      },
    };
    writeFileSync(join(stage, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
    if (existsSync(destination)) fail(`destination exists: ${destination}`, 'choose a new --out directory');
    renameSync(stage, destination);
    stage = undefined;
    return { ok: true, name: check.name, directory: destination, receipt: join(destination, 'receipt.json'),
      pack: join(destination, 'asset.skmotion'), storyboard: join(destination, 'storyboard.png'),
      frames: paint.tiles.length, warnings: receipt.checks.warnings, ...(textLayout && { textMeasured: textLayout.measured }), suspects: audit.suspects.length, budgetFindings: audit.findings.length,
      ...(rig && { rigChecks: (rig.rest ? 1 : 0) + rig.seams.length + rig.plants.length + rig.poses.length + rig.contours.length + rig.replays.length }) };
  } catch (error) {
    fail(error.message, error.hint ?? 'inspect the failing build phase and rerun', { ...error.extra, phase, published: false });
  } finally {
    if (stage) rmSync(stage, { recursive: true, force: true });
  }
}

/** Run an asset command on a file already read (and its landings aimed). */
function assetAction(action, input, path, flags, cwd, { file, source, binary, boards, aimed }) {
  const stem = input.replace(/(?:\.motion)?\.json$|\.skmotion$/i, '');
  if (action === 'unpack') {
    const destination = resolve(cwd, flags.out ?? `${stem}.unpacked.motion.json`);
    if (destination === path) fail('unpack output is the same file', 'use a different --out path');
    const size = jsonAssetSize(file, 2);
    if (size.bytes >= assetRuntime().MAX_ASSET_SOURCE_BYTES) {
      fail('expanded JSON exceeds the output limit', 'keep the binary asset or reduce the repeated embedded resources', size);
    }
    const json = JSON.stringify(file, null, 2) + '\n';
    writeOutput(destination, json, flags.force);
    return { ok: true, file: destination, bytes: Buffer.byteLength(json), name: file.name };
  }
  const isBundle = file.schema === 'skac.bundle/1';
  const asset = assetRuntime().selectArtboard(file, flags.artboard);
  const hostFonts = readFontOverrides(asset, flags.font, cwd);
  const bundleInfo = isBundle ? {
    bundle: file.name, artboards: Object.keys(file.artboards), defaultArtboard: file.defaultArtboard,
    selectedArtboard: flags.artboard ?? file.defaultArtboard,
  } : {};
  if (action === 'check') {
    const runtime = assetRuntime();
    const { warnings } = runtime.validateMachine(asset.machine, { clips: asset.clips });
    const summary = {
      ok: true, file: path, ...describe(asset), ...bundleInfo, ...(aimed && { aimed }), warnings: [...warnings, ...runtime.sparseBlendWarnings(asset)],
    };
    const authored = boards.get(isBundle ? flags.artboard ?? file.defaultArtboard : '');
    const severities = placementSeverities(cwd, Boolean(flags.strict || authored?.strict));
    // The placement checks judge the authored source; a packed .skmotion has no ids, landings or allowances left to read.
    const authoring = !binary && extname(path).toLowerCase() !== '.skmotion';
    const textRules = severities['skac/text-clear'] !== 'off' || severities['skac/text-in-plate'] !== 'off';
    const dataLayout = (nodes) => nodes.some((node) => (node.kind === 'group' && (node.row?.wrap || node.repeat || dataLayout(node.children)))
      || (node.kind === 'mesh' && Object.values(node.pins ?? {}).some((pin) => pin.children && dataLayout(pin.children))));
    const clear = authoring && (Boolean(authored?.landings.length) || dataLayout(asset.artboard.nodes)
      || (textRules && runtime.assetTextNodes(asset.artboard.nodes).length > 0));
    // skac/causal-chain reads the clip's keys, not a trace; its findings join the placement checks' or fail on their own.
    const chained = { problems: [] };
    if (authoring && authored?.chain && severities['skac/causal-chain'] !== 'off') {
      const { errors, warnings: chainWarnings, report } = causalChain(asset, authored.chain, severities['skac/causal-chain']);
      summary.chain = { severity: severities['skac/causal-chain'], ...report, errors: errors.length, warnings: chainWarnings.length };
      summary.warnings.push(...chainWarnings);
      chained.problems = errors.map((error) => ({ check: 'skac/causal-chain', ...error }));
      chained.summary = summary.chain;
    }
    if (!clear && chained.problems.length) {
      const more = chained.problems.length > 3 ? `; and ${chained.problems.length - 3} more (see problems)` : '';
      fail(chained.problems.slice(0, 3).map(({ error }) => error).join('; ') + more, chained.problems[0].hint, { file: path, problems: chained.problems, chain: summary.chain });
    }
    if (!asset.attachments?.length && !flags['text-layout'] && !clear) return summary;
    const viewport = traceViewport(flags.size) ?? summary.artboard;
    if (clear) {
      const visual = applyDefaultFont(asset);
      const rows = trace(visual, { ...flags, trace: placementTimes(visual, flags, authored?.landings) }, viewport);
      // Text ink comes from Skia's layout with the asset's fonts (host slots via --font); an image's ink from its alpha.
      return Promise.all([
        measureTextExtents(runtime.resolveAssetFonts(visual, hostFonts), runtime.assetTextSamples(visual, rows)),
        measureImageInk(visual.images, visual.imageSlots),
      ]).then(([extents, imageInk]) => {
        const found = placement(runtime, visual, rows, viewport, { extents, imageInk }, authored, severities, path, chained, Boolean(flags.strict || authored?.strict));
        return checkRest({ ...summary, ...found, warnings: [...summary.warnings, ...found.warnings] });
      });
    }
    return checkRest(summary);
  }
  function checkRest(summary) {
    const runtime = assetRuntime();
    const viewport = traceViewport(flags.size) ?? summary.artboard;
    if (!asset.attachments?.length && !flags['text-layout']) return summary;
    const rows = trace(asset, flags, viewport);
    if (asset.attachments?.length) {
      const attachments = runtime.measureAttachments(asset.attachments, rows);
      const violation = attachments.find((item) => item.distance > item.maxDistance);
      if (violation) {
        const { from, to, distance, maxDistance, t_ms: at } = violation;
        fail(`attachment ${from} → ${to} is ${distance} artboard points apart at ${at} ms (limit ${maxDistance})`,
          'render the reported time with asset frame to inspect the points and their transforms', { file: path, attachments });
      }
      summary.attachments = attachments;
      summary.samples = rows.length;
    }
    if (!flags['text-layout']) return summary;
    const visual = binary || extname(path).toLowerCase() === '.skmotion' ? asset : applyDefaultFont(asset);
    const samples = new Set(rows.map(({ t_ms }) => t_ms)).size;
    return measureTextLayout(runtime.resolveAssetFonts(visual, hostFonts), runtime.assetTextSamples(visual, rows), viewport, samples)
      .then(({ stats, warnings: textWarnings }) => {
        // --text-layout names a text whose glyphs its fonts lack as text-layout-unavailable; the placement checks' fallback warning then
        // says the same of the same node, so it gives way.
        const named = new Set(textWarnings.filter(({ code }) => code === 'text-layout-unavailable').map(({ where }) => where));
        const own = summary.warnings.filter(({ code, where }) => code !== 'text-layout-fallback' || !named.has(where));
        return { ...summary, textLayout: stats, warnings: [...own, ...textWarnings] };
      });
  }
  if (action === 'trace') return { ok: true, name: asset.name, trace: trace(asset, flags) };
  if (action === 'video') {
    if (flags.trace !== undefined) fail('--trace does not set the asset video clock', 'use --duration-ms and --fps; sample an individual frame with asset frame');
    const clip = namedClip(asset, flags);
    const timelinePath = flags['audio-timeline'] === undefined ? undefined : resolve(cwd, flags['audio-timeline']);
    const audioFile = flags['audio-file'] === undefined ? undefined : resolve(cwd, flags['audio-file']);
    if (audioFile !== undefined && flags.audio !== undefined) {
      fail('asset video accepts one audio source', 'use --audio or --audio-file, not both');
    }
    if (timelinePath && (clip || flags.commands !== undefined || flags.audio !== undefined || audioFile !== undefined)) {
      fail('audio timeline supplies both the audio and timed machine triggers', 'omit --clip, --commands, --audio and --audio-file when using --audio-timeline');
    }
    const suffix = flags.artboard && isBundle ? `.${flags.artboard}` : '';
    const destination = resolve(cwd, flags.out ?? `${stem}${suffix}.mp4`);
    if (destination === path || destination === timelinePath || destination === audioFile || extname(destination).toLowerCase() !== '.mp4') {
      fail('asset video output must be a separate MP4 file', 'choose a different --out path ending in .mp4');
    }
    if (!flags.force && existsSync(destination)) fail(`destination exists: ${destination}`, 'pick another destination or pass --force');
    const even = (n) => Math.ceil(n / 2) * 2;
    const size = traceViewport(flags.size) ?? { width: even(asset.artboard.width), height: even(asset.artboard.height) };
    const duration = flags['duration-ms'] === undefined ? clip?.ms : Number(flags['duration-ms']);
    const timing = videoTiming({ duration, fps: flags.fps === undefined ? 30 : Number(flags.fps), ...size });
    const background = flags.background ?? '#000000';
    if (!/^#[\da-f]{6}$/i.test(background)) fail('invalid asset video background', 'use an opaque #RRGGBB colour, like --background=#13212E');
    const timeline = timelinePath && readPreviewAudioTimeline(timelinePath, asset, destination, { embeddedOnly: true });
    const audioName = timeline?.resource ?? flags.audio;
    if (audioName !== undefined && !Object.hasOwn(asset.audio ?? {}, audioName)) {
      fail(`unknown embedded audio "${audioName}"`, 'name an audio resource on the selected board, or omit --audio for silent video');
    }
    const cmd = flags.commands ? parseCommands(flags.commands) : { events: [], captures: [] };
    const events = timeline ? timeline.cues.map(({ name, ms }) => ({ name, at: ms / 1000 })) : cmd.events;
    if (cmd.captures.length || events.length > 1000 || events.some(({ at }) => !Number.isFinite(at) || at < 0 || at * 1000 > timing.times.at(-1))) {
      fail('asset video command falls outside its sampled frames', 'use up to 1000 input events, no screenshots, and leave a frame after the last cue');
    }
    const rows = clip ? sampleClip(asset, clip, flags, timing.times)
      : (() => {
        try { return assetRuntime().traceAsset(asset, timing.times, events, Boolean(flags.reduced), size); }
        catch (error) { fail(error.message, 'run skac asset check <file> to inspect supported inputs'); }
      })();
    const visual = binary || extname(path).toLowerCase() === '.skmotion' ? asset : applyDefaultFont(asset);
    const { fonts, warnings } = previewFonts(assetRuntime().resolveAssetFonts(visual, hostFonts));
    const drawn = { ...visual, fonts };
    return (visual.imageInk ? Promise.resolve(drawn) : addRowImageInk(drawn))
      .then((board) => renderAssetVideo({ asset: board, rows, destination, size, audioName, audioFile, timing, background, force: flags.force }))
      .then(({ bytes, audio, rendering }) => ({
        ok: true, file: destination, source: path, name: asset.name, format: 'mp4', renderer: 'canvaskit',
        codec: 'h264', ...size, fps: timing.fps, frames: timing.frames, durationMs: timing.durationMs, bytes, audio, rendering,
        ...bundleInfo, ...(warnings.length && { warnings }),
      }));
  }
  if (action === 'preview') {
    const size = flags.size === undefined ? [asset.artboard.width, asset.artboard.height] : dimensions(flags.size);
    if (!size) fail('invalid preview size', 'use two dimensions from 1 to 4096, like --size=360x640');
    const suffix = flags.artboard && isBundle ? `.${flags.artboard}` : '';
    const destination = resolve(cwd, flags.out ?? `${stem}${suffix}.preview.html`);
    if (destination === path) fail('preview output is the same file', 'use a different --out path');
    const { warnings: fontWarnings } = previewFonts(assetRuntime().resolveAssetFonts(asset, hostFonts));
    const warnings = svgTextWarnings(asset, fontWarnings);
    const duration = flags['duration-ms'] === undefined ? undefined : Number(flags['duration-ms']);
    if (duration !== undefined && (!Number.isInteger(duration) || duration < 1 || duration > 60000)) {
      fail('invalid asset preview duration', 'use whole milliseconds from 1 to 60000');
    }
    if (duration !== undefined && flags['audio-timeline'] !== undefined) {
      fail('audio sets the preview duration', 'omit --duration-ms when using --audio-timeline');
    }
    const timelinePath = flags['audio-timeline'] === undefined ? undefined : resolve(cwd, flags['audio-timeline']);
    if (destination === timelinePath) fail('preview would overwrite its audio timeline', 'use a different --out path');
    const timeline = timelinePath && readPreviewAudioTimeline(timelinePath, asset, destination);
    writeOutput(destination, previewHTML(source, size, Boolean(flags.reduced), flags.artboard, hostFonts, timeline, duration), flags.force);
    return { ok: true, file: destination, source: path, name: asset.name, renderer: 'svg', ...(duration !== undefined && { durationMs: duration }), ...(timeline && { audioTimeline: { clock: 'media', source: timeline.resource ? 'asset' : timeline.local ? 'embedded' : 'https', cues: timeline.cues.length } }), ...bundleInfo, ...(warnings.length && { warnings }) };
  }
  if (action === 'types') {
    const suffix = flags.artboard && isBundle ? `.${flags.artboard}` : '';
    const destination = resolve(cwd, flags.out ?? `${stem}${suffix}.bindings.d.ts`);
    if (destination === path) fail('source and destination are the same file', 'choose another path with --out');
    const declaration = bindingsDeclaration(asset);
    if (flags.check) {
      if (!existsSync(destination) || readFileSync(destination, 'utf8') !== declaration) {
        fail('asset bindings are missing or stale', 'run asset types with --force to regenerate', { file: destination });
      }
    } else writeOutput(destination, declaration, flags.force);
    return { ok: true, name: asset.name, file: destination, ...bundleInfo };
  }
  if (action === 'cost') {
    let size = { width: asset.artboard.width, height: asset.artboard.height };
    if (flags.size !== undefined) {
      const sides = dimensions(flags.size);
      if (!sides) fail('invalid frame size', 'use two dimensions from 1 to 4096, like --size=360x640');
      size = { width: sides[0], height: sides[1] };
    }
    const longest = Math.max(0, ...Object.values(asset.clips ?? {}).map((clip) => clip?.ms ?? 0));
    const rows = trace(asset, { ...flags, trace: flags.trace ?? `0:${Math.min(Math.max(longest, 1000), 7984)}:16` });
    const visual = binary || extname(path).toLowerCase() === '.skmotion' ? asset : applyDefaultFont(asset);
    const { fonts, warnings } = previewFonts(assetRuntime().resolveAssetFonts(visual, hostFonts));
    const drawn = { ...visual, fonts };
    return (visual.imageInk ? Promise.resolve(drawn) : addRowImageInk(drawn)).then((board) => measureAssetFrames(board, rows, size)).then((cost) => ({
      ok: true, name: asset.name, size, renderer: 'canvaskit-cpu', ...cost,
      note: 'Times are from the CPU rasteriser in Node: compare files and versions, not phones. Objects per frame are what the draw code allocates each frame on the UI thread.',
      ...(warnings.length && { warnings }),
    }));
  }
  if (action === 'audit') {
    const rate = flags.fps === undefined ? undefined : Number(flags.fps);
    if (rate !== undefined && (!Number.isInteger(rate) || rate < 1 || rate > 60)) fail('invalid --fps', 'use an integer from 1 to 60');
    // A default agent audit must inspect authored motion, not accidentally trace their idle entry state.
    const animated = flags.clip === undefined && !flags.commands
      ? Object.entries(asset.clips).filter(([, clip]) => clip.ms > 0 && Object.keys(clip.tracks).length > 0)
      : [];
    if (animated.length) {
      const reports = animated.slice(0, 32).map(([clip]) =>
        assetAction(action, input, path, { ...flags, clip, strict: false, fps: undefined, _wideCadenceAudit: rate !== undefined }, cwd, { file, source, binary, boards, aimed }));
      const findings = reports.flatMap((r) => r.findings.map((item) => ({ clip: r.clip, ...item })));
      const suspects = reports.flatMap((r) => r.suspects.map((item) => ({ clip: r.clip, ...item })))
        .sort((a, b) => b.priority - a.priority).slice(0, 16);
      const span = flags.trace ? traceTimes(flags.trace) : [0, Math.min(60000, Math.max(...animated.map(([,clip]) => clip.ms)))];
      const cadence = rate !== undefined ? cadenceAuditFor(asset, flags, span[0], span.at(-1), rate) : undefined;
      const result = { ok: true, mode: 'clip-scan', name: asset.name, source: path, ...bundleInfo,
        scannedClips: reports.length, omittedClips: animated.slice(32).map(([name]) => name),
        clips: reports.map(({ clip, samples, movingChannels, suspectCount }) => ({ clip, samples, movingChannels, suspectCount })),
        findings, suspects, ...(cadence && { cadence }),
        note: 'Default audit scans named clips. Cadence uses the combined entry playback. Pass --commands to audit a machine replay, including interruptions.' };
      if (flags.strict && findings.length) {
        const { ok: _ok, ...evidence } = result;
        fail('asset motion exceeds the selected budget', 'inspect the reported timestamps or adjust the budget if the motion is intentional', evidence);
      }
      return result;
    }
    const selected = namedClip(asset, flags);
    const longest = selected?.ms ?? Math.max(0, ...Object.values(asset.clips).map((clip) => clip.ms));
    // The default is dense enough for a quick look. Pass explicit times to enforce a project cadence.
    const end = selected ? Math.min(60000, Math.max(16, Math.ceil(longest))) : auditEnd(longest, flags.commands);
    const step = Math.max(8, Math.ceil(end / 400));
    const spec = flags.trace ?? `0:${end}:${step}`;
    const times = traceTimes(spec);
    if (times.length < 2 || times.some((t, i) => i > 0 && t <= times[i - 1])) {
      fail('audit needs at least two increasing sample times', 'use an increasing fixed cadence like --trace=0:1000:8');
    }
    const rows = selected
      ? sampleClip(asset, selected, flags, times)
      : trace(asset, { ...flags, trace: spec });
    const names = [...new Set(flags.channel ?? (selected ? Object.keys(asset.clips[flags.clip].tracks) : Object.keys(asset.channels)))];
    if (!names.length && flags.channel === undefined) return { ok: true, name: asset.name, mode: 'static', findings: [], suspects: [] };
    const channelBudget = flags._wideCadenceAudit || (rate !== undefined && flags.channel === undefined) ? 1024 : 512;
    if (!names.length || names.length > channelBudget || names.some((name) => !Object.hasOwn(asset.channels, name))) {
      fail(`audit needs 1 to ${channelBudget} declared channels`, 'use --channel=<name> for each channel to inspect, or list channels with asset check');
    }
    const budget = (key) => {
      if (flags[key] === undefined) return undefined;
      const value = Number(flags[key]);
      if (!flags[key].trim() || !Number.isFinite(value) || value < 0) fail(`invalid --${key}`, 'use a non-negative finite number');
      return value;
    };
    const thresholds = { maxStep: budget('max-step'), maxHold: budget('max-hold'), epsilon: budget('epsilon') ?? 0.0001 };
    const result = auditMotion(rows, names, thresholds);
    const cadence = rate !== undefined ? cadenceAuditFor(asset, flags, times[0], times.at(-1), rate, selected) : undefined;
    const outArgs = [...(flags.clip ? [`--clip=${flags.clip}`] : []),
      ...(flags.commands ? [`--commands=${flags.commands}`] : []),
      ...(flags.size ? [`--size=${flags.size}`] : []), ...(flags.artboard ? [`--artboard=${flags.artboard}`] : []),
      ...(flags.font ?? []).map((font) => `--font=${font}`), ...(flags.reduced ? ['--reduced'] : [])];
    const suspects = result.suspects.map(({ score, ...s }) => {
      const cuts = [...new Set([Math.max(0, s.fromMs - 32), s.fromMs, Math.round((s.fromMs + s.toMs) / 2), s.toMs,
        Math.min(60000, s.toMs + 32)])].sort((a, b) => a - b);
      const safe = (str) => String(str).replace(/[^a-z0-9_-]/gi, '_');
      const output = join('skia-motion-out', 'audit', `${safe(asset.name)}-${safe(flags.clip ?? 'replay')}-${safe(s.channel)}-${s.fromMs}-${safe(s.code)}.png`);
      return { ...s, priority: +score.toFixed(3),
        inspectArgv: ['skac', 'asset', 'storyboard', path, `--trace=${cuts.join(',')}`, `--out=${output}`, ...outArgs, '--force'] };
    });
    const compact = flags.channel === undefined;
    const report = { ok: true, name: asset.name, source: path, ...(selected && { clip: flags.clip }), ...bundleInfo,
      trace: spec, samples: rows.length, thresholds, ...result, ...(cadence && { cadence }),
      channels: compact ? result.channels.slice(0, 12) : result.channels, suspects,
      note: 'Authored channel samples, not device frame timing. Auto suspects are advisory. Holds before the first change or after the last change are ignored.' };
    if (flags.strict && report.findings.length) {
      const { ok: _ok, ...evidence } = report;
      fail('asset motion exceeds the selected budget', 'inspect the reported timestamps with asset storyboard, or adjust the budget if the motion is intentional', evidence);
    }
    return report;
  }
  if (action === 'storyboard') {
    const selected = namedClip(asset, flags);
    const natural = asset.artboard;
    const scale = Math.min(1, 480 / Math.max(natural.width, natural.height));
    const size = traceViewport(flags.size) ?? {
      width: Math.max(1, Math.round(natural.width * scale)),
      height: Math.max(1, Math.round(natural.height * scale)),
    };
    const longest = Math.max(0, ...Object.values(asset.clips ?? {}).map((clip) => clip?.ms ?? 0));
    const events = !flags.trace && flags.commands ? parseCommands(flags.commands).events : [];
    const cues = [...new Set(events.map(({ at }) => Math.round(at * 1000)))].sort((a, b) => a - b);
    const duration = selected ? Math.min(60000, Math.max(1, Math.ceil(selected.ms))) : Math.min(60000, Math.max(1000, Math.ceil(longest), (cues.at(-1) ?? 0) + Math.max(300, Math.ceil(longest))));
    const moments = new Set(Array.from({ length: 9 }, (_, i) => Math.round(i * duration / 8)));
    // Prioritise before/after the first few cues. For dense scripts the caller can choose a range.
    for (const t of cues.slice(0, 4)) {
      for (const delta of [-1, 0, 80, 200]) moments.add(Math.max(0, Math.min(duration, t + delta)));
    }
    const traceSpec = flags.trace ?? [...moments].sort((a, b) => a - b).join(',');
    const times = traceTimes(traceSpec);
    if (times.length > 48) fail('storyboard has more than 48 frames', 'use fewer sample times or split the interaction into two sheets');
    const defaultColumns = Math.min(4, Math.ceil(Math.sqrt(times.length)));
    const requested = flags.columns === undefined ? defaultColumns : Number(flags.columns);
    if (!Number.isInteger(requested) || requested < 1 || requested > 12) {
      fail('invalid storyboard columns', 'use an integer from 1 to 12');
    }
    const columns = Math.min(requested, times.length);
    const pad = 8, labelHeight = 22;
    const width = pad + columns * (size.width + pad);
    const height = pad + Math.ceil(times.length / columns) * (size.height + labelHeight + pad);
    if (width > 4096 || height > 4096) fail('storyboard exceeds 4096 pixels on an edge', 'lower --size, change --columns, or sample fewer frames');
    const suffix = flags.artboard && isBundle ? `.${flags.artboard}` : '';
    const destination = resolve(cwd, flags.out ?? `${stem}${suffix}.storyboard.png`);
    if (destination === path || extname(destination).toLowerCase() !== '.png') {
      fail('storyboard output must be a separate PNG file', 'choose a different --out path ending in .png');
    }
    if (!flags.force && existsSync(destination)) fail(`destination exists: ${destination}`, 'pick another destination or pass --force');
    const rows = selected ? sampleClip(asset, selected, flags, times) : trace(asset, { ...flags, trace: traceSpec }, size);
    const tiles = rows.map((row, index) => ({
      x: pad + (index % columns) * (size.width + pad),
      y: pad + Math.floor(index / columns) * (size.height + labelHeight + pad) + labelHeight,
      width: size.width, height: size.height, t_ms: row.t_ms, states: row.states, markers: row.markers,
    }));
    const visual = binary || extname(path).toLowerCase() === '.skmotion' ? asset : applyDefaultFont(asset);
    const { fonts, warnings } = previewFonts(assetRuntime().resolveAssetFonts(visual, hostFonts));
    const drawn = { ...visual, fonts };
    return (visual.imageInk ? Promise.resolve(drawn) : addRowImageInk(drawn))
      .then((board) => renderAssetStoryboard(board, rows, tiles, { width, height, labelHeight }, flags.background))
      .then((bytes) => {
        writeOutput(destination, bytes, flags.force);
        return { ok: true, name: asset.name, file: destination, renderer: 'canvaskit', width, height, columns, tiles,
          ...bundleInfo, ...(warnings.length && { warnings }) };
      });
  }
  if (action === 'frame') {
    if (flags.trace && /[,:]/.test(flags.trace)) fail('asset frame takes one time', 'like --trace=250');
    let size;
    if (flags.size !== undefined) {
      const sides = dimensions(flags.size);
      if (!sides) fail('invalid frame size', 'use two dimensions from 1 to 4096, like --size=1200x240');
      size = { width: sides[0], height: sides[1] };
    }
    const [row] = trace(asset, flags);
    const png = Boolean(flags.out) && extname(flags.out).toLowerCase() === '.png';
    const destination = resolve(cwd, flags.out ?? `${stem}-${row.t_ms}.${png ? 'png' : 'svg'}`);
    if (destination === path) fail('source and destination are the same file', 'choose another path with --out');
    const visual = binary || extname(path).toLowerCase() === '.skmotion' ? asset : applyDefaultFont(asset);
    const { fonts, warnings } = previewFonts(assetRuntime().resolveAssetFonts(visual, hostFonts));
    if (png) {
      // The PNG comes from the app's own draw code over CanvasKit: blur, gradients and text as on the phone.
      const pixels = size ?? { width: asset.artboard.width, height: asset.artboard.height };
      const drawn = { ...visual, fonts };
      return (visual.imageInk ? Promise.resolve(drawn) : addRowImageInk(drawn)).then((board) => renderAssetPNG(board, row.channels, row.values, pixels, flags.background)).then((bytes) => {
        writeOutput(destination, bytes, flags.force);
        return { ok: true, name: asset.name, file: destination, t_ms: row.t_ms, states: row.states, renderer: 'canvaskit', ...(warnings.length && { warnings }) };
      });
    }
    writeOutput(destination, assetRuntime().assetSVG({ ...visual, fonts }, row.channels, size, row.values), flags.force);
    const svgWarnings = svgTextWarnings(asset, warnings);
    return { ok: true, name: asset.name, file: destination, t_ms: row.t_ms, states: row.states, renderer: 'svg', ...(svgWarnings.length && { warnings: svgWarnings }) };
  }
  const destination = resolve(cwd, flags.out ?? `${stem}.skmotion`);
  if (destination === path) fail('source and destination are the same file', 'choose another path with --out');
  const format = flags.format ?? 'auto';
  if (!['auto', 'json', 'binary', 'compact'].includes(format)) fail('unknown asset format', 'choose --format=auto, --format=json, --format=binary or --format=compact');
  const pruned = isBundle ? {
    ...file, artboards: Object.fromEntries(Object.entries(file.artboards).map(([name, artboard]) => [name, packArtboard(artboard)])),
  } : packArtboard(asset);
  const packedBoards = isBundle ? Object.values(pruned.artboards) : [pruned];
  if (packedBoards.some((board) => rowImages(board).size)) {
    return Promise.all(packedBoards.map(addRowImageInk)).then(() => writePack(pruned, { destination, format, flags, bundleInfo }));
  }
  return writePack(pruned, { destination, format, flags, bundleInfo });
}

/** A row places an embedded image by its alpha ink; the app cannot read pixels, so pack writes the ink for it (and a PNG frame of a source). */
async function addRowImageInk(board) {
  const names = rowImages(board);
  if (!names.size) return board;
  const ink = await measureImageInk(Object.fromEntries([...names].map((name) => [name, board.images[name]])));
  board.imageInk = Object.fromEntries([...ink].map(([name, box]) => [name, box.map((side) => Math.round(side * 10000) / 10000)]));
  return board;
}

/** Embedded images placed by a row (not host slots, which are placed by their box). */
function rowImages(board) {
  const names = new Set();
  const visit = (nodes) => nodes.forEach((node) => {
    if (node.kind === 'mesh') for (const pin of Object.values(node.pins ?? {})) if (pin.children) visit(pin.children);
    if (node.kind !== 'group') return;
    if (node.row) for (const child of node.children) if (child.kind === 'image' && !board.imageSlots?.[child.image]) names.add(child.image);
    visit(node.children);
  });
  visit(board.artboard.nodes);
  return names;
}

function writePack(pruned, { destination, format, flags, bundleInfo }) {
  const packedFile = flags.fonts === 'host' ? packHostFonts(pruned) : applyDefaultFont(pruned);
  const limit = assetRuntime().MAX_ASSET_BYTES;
  let packed;
  let sizeBreakdown;
  let trackSavingsBytes = 0;
  let encoded;
  const runtime = assetRuntime();
  const encode = (compact) => runtime.encodeBinaryAsset(packedFile, (text) => Buffer.from(text, 'utf8'), limit, compact);
  try {
    if (format === 'auto') {
      let candidate;
      try {
        candidate = encode(true);
      } catch (error) {
        // The header can push an otherwise valid JSON pack over the limit. Preserve that old path.
        if (!error.sizeBreakdown || flags.autoFallback === 'binary' || jsonAssetSize(packedFile).bytes > limit) throw error;
        format = 'json';
      }
      if (candidate) {
        const plainBinaryFits = candidate.data.length + candidate.trackSavingsBytes <= limit;
        if (candidate.trackSavingsBytes >= 256 || !plainBinaryFits) {
          format = 'compact';
          encoded = candidate;
        } else if (flags.autoFallback !== 'binary' && jsonAssetSize(packedFile).bytes <= limit) {
          // Small packs keep the historical pack format instead of requiring a newer reader for a negligible win.
          format = 'json';
        } else {
          format = 'binary';
          if (!candidate.trackSavingsBytes) encoded = candidate;
        }
      }
    }
    if (format !== 'json') {
      ({ data: packed, sizeBreakdown, trackSavingsBytes } = encoded ?? encode(format === 'compact'));
      format = trackSavingsBytes ? 'compact' : 'binary';
      runtime.parseAssetFile(packed);
    } else {
      const size = jsonAssetSize(packedFile);
      if (size.bytes > limit) fail('packed asset exceeds 1 MiB', 'reduce embedded resources or omit --format to try automatic compact packing', size);
      sizeBreakdown = size.sizeBreakdown;
      const json = JSON.stringify(packedFile);
      runtime.parseAssetFile(json);
      packed = size.bytes < limit ? `${json}\n` : json;
      if (size.bytes < limit) sizeBreakdown.scene++;
    }
  } catch (error) {
    if (error instanceof CliError) throw error;
    const details = error.sizeBreakdown ? { bytes: error.bytes, sizeBreakdown: error.sizeBreakdown } : undefined;
    fail(error.message, 'check embedded resources and pack again', details);
  }
  writeOutput(destination, packed, flags.force);
  return { ok: true, file: destination, bytes: Buffer.byteLength(packed), sizeBreakdown, format, ...(trackSavingsBytes && { trackSavingsBytes, requiresCompactReader: true }),
    ...describe(assetRuntime().selectArtboard(packedFile, flags.artboard)), ...bundleInfo,
    next: 'skac asset preview <file.skmotion>',
  };
}

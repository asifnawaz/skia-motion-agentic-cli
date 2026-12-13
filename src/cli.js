import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseCommands } from './args.js';
import { assetCommand } from './asset.js';
import { loadConfig } from './config.js';
import { boxProbe, check, lint, pixelProbe, stats, story, trace } from './blind.js';
import { compareVideos } from './compare.js';
import { compareVideoParity } from './video-parity.js';
import { compareVideoReview } from './video-review.js';
import { assertSettled, gatedCheck } from './draft.js';
import { exportScene } from './export.js';
import { loadClips, machineCommand } from './machine.js';
import { doctor } from './doctor.js';
import { docsCommand } from './docs.js';
import * as lintModule from './lint.js';
import { inspect, add } from './project.js';
import * as rigModule from './rig.js';
import * as rulesModule from './rules.js';
import { render, screenshot, stillPixels, verify } from './render.js';
import { createProject, samples } from './scaffold.js';
import { schema } from './schema.js';
import { update } from './update.js';
import { CliError, errorDoc, fail, toJson } from './util.js';

const SPEC = {
  bool: ['parity', 'review', 'verify', 'screenshot', 'render', 'sheet', 'force', 'help', 'stats', 'story', 'check', 'fix', 'version', 'draw', 'machine', 'reduced', 'text-layout', 'strict', 'require-rig', 'require-text-layout'],
  str: ['probe', 'probe-box', 'at','advance', 'commands', 'out', 'scale', 'size', 'fps', 'frames', 'event', 'expect', 'baseline',
    'search', 'as', 'trace', 'artboard', 'format', 'fonts', 'export', 'entry', 'root', 'out-dir', 'gl', 'background', 'columns', 'clip', 'max-step', 'max-hold', 'epsilon', 'rig-contract', 'audio-timeline', 'duration-ms', 'audio', 'audio-file'],
  list: ['docs-dir', 'font', 'channel'],
};

// What the blind-mode commands in blind.js compose; unit tests pass stubs instead.
const DEPS = { lint: lintModule, rig: rigModule, rules: rulesModule, compare: { compareVideos }, pixels: { stillPixels } };

const version = () =>
  JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8')).version;

const number = (text, flag) => {
  const n = Number(text);
  if (text === undefined || !Number.isFinite(n) || n < 0) fail(`--${flag} needs a number`, `like --${flag}=1.5`);
  return n;
};

/** Run one command and return its JSON document. */
export const execute = (argv, cwd = process.cwd()) => {
  const { pos, flags } = parseArgs(argv, SPEC);
  if (flags.version) return { ok: true, name: 'skac', version: version() };
  const cfg = loadConfig(cwd, { entry: flags.entry, root: flags.root, out: flags['out-dir'], docs: flags['docs-dir'], gl: flags.gl });
  const [first, ...rest] = pos;
  if (!first || flags.help) {
    return {
      ok: true, name: 'skac', version: version(),
      commands: ['--version', 'doctor', 'docs [topic [section]] [--search text]', 'create [dir]', 'add <Name> [--draw]', 'samples [name] [dir]', 'schema [Name]',
        'inspect [Name]', 'compare <mp4...> [--parity | --review]', 'lint [files...] [--fix]', 'update [--force] [--check]',
        'asset guide | sample | image | resource | check | trace | frame | preview | video | types | pack | unpack',
        '<Name> --stats | --story | --check  (blind mode: no image; the first --check of a scene answers draft: improve the two weakest beats it names)',
        '<Name> --probe=x,y[;x,y] --at=t  (colour at points in pt, AARRGGBB, as rive)',
        '<Name> --probe-box=x,y,w,h --at=t  (the box\'s top 8 colours by pixel count, with share and bbox in pt)',
        '<Name> --trace=0,300,800 | --trace=every:100  (a machine scene\'s states, values and channels at those ms)',
        '<Name> --machine  (judge <Name>.machine.json: problems, warnings, and each layer\'s graph)',
        '<Name> --export <app-dir> [--force]  (write one <Name>.tsx into the app: the component, rig, draw and the engine parts they use; needs add --draw and a check after a change)',
        '<Name> --verify | --screenshot --at=0.5,4.0 [--sheet] | --render | --commands "tap@4.0"'],
      next: ['skac docs blind', 'skac doctor'],
    };
  }
  switch (first) {
    case 'asset': return assetCommand(rest, flags, cwd);
    case 'doctor': return doctor(cfg, version());
    case 'docs': return docsCommand(cfg, { topic: rest[0], section: rest.slice(1).join(' ') || undefined, search: flags.search, as: flags.as });
    case 'create':
    case 'init': return createProject(rest[0], { force: flags.force });
    case 'add': return add(cfg, rest[0], { size: flags.size, fps: flags.fps, frames: flags.frames, draw: flags.draw });
    case 'samples': return samples(rest[0], rest[1], { force: flags.force });
    case 'schema': return schema(cfg, rest[0]);
    case 'inspect': return inspect(cfg, rest[0]);
    case 'lint': return lint(cfg, rest, { fix: flags.fix }, DEPS);
    case 'update': return update(cfg, { force: flags.force, check: flags.check });
    case 'compare':
      if (flags.parity && flags.review) fail('choose parity or review', 'use --parity for exact decoded frames or --review for visual and motion evidence');
      if (flags.review) return compareVideoReview(rest, flags, cwd);
      if (flags.parity) return compareVideoParity(rest, flags, cwd);
      return compareVideos(rest, {
        event: flags.event === undefined ? undefined : number(flags.event, 'event'),
        expect: flags.expect,
        baseline: flags.baseline,
      });
    default: break;
  }
  return composition(cfg, first, flags);
};

const composition = (cfg, name, flags) => {
  const cmd = flags.commands ? parseCommands(flags.commands) : { events: [], captures: [] };
  const times = [
    ...(flags.at ? flags.at.split(',').map((t) => number(t.trim(), 'at')) : []),
    ...(flags.advance !== undefined ? [number(flags.advance, 'advance')] : []),
    ...cmd.captures,
  ].filter((t, i, a) => a.indexOf(t) === i);
  const wantsShots = flags.screenshot || (flags.commands && cmd.captures.length > 0);
  const events = cmd.events;
  const event = flags.event === undefined ? undefined : number(flags.event, 'event');
  if (flags.probe !== undefined) {
    if (times.length > 1) fail('--probe reads one time', 'pass one --at=<seconds>');
    return pixelProbe(cfg, name, { points: flags.probe, at: times[0] ?? 0, events }, DEPS);
  }
  if (flags['probe-box'] !== undefined) {
    if (times.length > 1) fail('--probe-box reads one time', 'pass one --at=<seconds>');
    return boxProbe(cfg, name, { box: flags['probe-box'], at: times[0] ?? 0, events }, DEPS);
  }
  if (flags.trace !== undefined) return trace(cfg, name, { events, at: flags.trace }, DEPS);
  if (flags.machine) return machineCommand(cfg, name, { clips: loadClips(cfg, name)?.clips });
  if (flags.stats) return stats(cfg, name, { events }, DEPS);
  if (flags.story) return story(cfg, name, { events }, DEPS);
  if (flags.check) return gatedCheck(cfg, name, { events }, DEPS, check);
  if (flags.export !== undefined) return exportScene(cfg, name, { dir: flags.export, force: flags.force, version: version(), gate: () => assertSettled(cfg, name, DEPS) }, DEPS, check);
  if (flags.verify) return verify(cfg, name, { events });
  if (wantsShots) return screenshot(cfg, name, { times, sheet: flags.sheet, events });
  if (flags.render || flags.commands) {
    return render(cfg, name, { out: flags.out, scale: flags.scale === undefined ? 2 : number(flags.scale, 'scale'), events, event });
  }
  const doc = inspect(cfg, name);
  doc.next = [`skac ${name} --check`, `skac ${name} --story`, `skac ${name} --verify`, `skac ${name} --screenshot --at=0.5,4.0 --sheet`, `skac ${name} --render`, `skac ${name} --commands "tap@4.0"`];
  return doc;
};

/** The entry point: one JSON document on stdout, exit 1 when it says ok:false or an error was thrown. */
export const main = async (argv) => {
  let doc;
  try {
    doc = await execute(argv);
  } catch (e) {
    if (!(e instanceof CliError)) {
      process.stderr.write(`${e && e.stack ? e.stack : e}\n`);
      doc = { ok: false, error: `unexpected failure: ${e && e.message}`, hint: 'this is a bug in skac; the stack is on stderr' };
    } else doc = errorDoc(e);
  }
  process.stdout.write(toJson(doc));
  process.exitCode = doc.ok === false ? 1 : 0;
};

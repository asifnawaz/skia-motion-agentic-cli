// Benchmark the CLI loop an agent actually runs. Node only; no app or emulator.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const cli = fileURLToPath(new URL('../bin/skac.js', import.meta.url));
const fixture = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../templates/assets/reward-counter.json', import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), 'skac-storyboard-bench-'));
const times = process.argv[3] ? process.argv[3].split(',').map(Number) : [0, 98, 121, 204, 330, 560];
const run = (...args) => JSON.parse(execFileSync(process.execPath, [cli, 'asset', ...args], { cwd, encoding: 'utf8' }));
const timed = (fn) => { const start = performance.now(); fn(); return performance.now() - start; };
const median = (samples) => [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)];
const isPng = (file) => readFileSync(file).subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
try {
  const source = run('pack', fixture, '--format=binary', '--out=reward.skmotion').file;
  const viewport = process.argv[4] ?? '280x114';
  const commands = process.argv[5] ?? 'xpLabel="+250 XP"@0 land@0.1';
  const args = [`--commands=${commands}`, `--size=${viewport}`, '--force'];
  const frames = () => {
    for (const t of times) {
      const r = run('frame', source, `--trace=${t}`, `--out=f-${t}.png`, ...args);
      if (r.t_ms !== t || !isPng(r.file)) throw new Error('A frame render failed');
    }
  };
  const storyboard = () => {
    const r = run('storyboard', source, `--trace=${times.join(',')}`, '--out=sheet.png', ...args);
    if (!isPng(r.file) || r.tiles.map((f) => f.t_ms).join(',') !== times.join(',')) throw new Error('Storyboard render failed');
  };
  frames();
  storyboard();
  const individual = [], bundled = [];
  for (let i = 0; i < 5; i++) {
    if (i % 2 === 0) { individual.push(timed(frames)); bundled.push(timed(storyboard)); }
    else { bundled.push(timed(storyboard)); individual.push(timed(frames)); }
  }
  console.log(JSON.stringify({ frames: times.length, trials: individual.length, source: process.argv[2] ?? 'packed reward-counter',
    frameViewport: viewport, individualMs: individual.map(Math.round), contactSheetMs: bundled.map(Math.round),
    medianIndividualMs: Math.round(median(individual)), medianSheetMs: Math.round(median(bundled)),
    speedup: +(median(individual) / median(bundled)).toFixed(2) }, null, 2));
} finally { rmSync(cwd, { recursive: true, force: true }); }

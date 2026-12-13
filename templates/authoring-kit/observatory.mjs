// This scene uses the same helpers with different timing, art and settings.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { composeScene, glow, rainLayer } from '../../src/authoring-kit.js';

const width = 240, height = 360;
export const createObservatory = () => composeScene({
  name: 'Observatory', width, height, fragments: [
    { nodes: [{ kind: 'roundRect', x: 0, y: 0, width, height, radius: 0, fill: '#1B1732' }] },
    { nodes: [
      glow({ x: 'beaconX', y: 146, radius: 67, color: '#AAA6FF', blend: 'plus' }),
      { kind: 'ellipse', x: 51, y: 196, width: 138, height: 107, fill: '#151527' },
      { kind: 'roundRect', x: 42, y: 243, width: 156, height: 80, radius: 5, fill: '#151527' },
    ],
    channels: { beaconX: 71 },
    clips: { beacon: { ms: 2300, tracks: { beaconX: [[0, 71], [1150, 169, 'inOut'], [2300, 71, 'inOut']] } } },
    layers: [{ name: 'signal', entry: 'lit', states: { lit: { clip: 'beacon', loop: 'loop' } } }] },
    rainLayer({ id: 'storm', width, height, tileHeight: 180, count: 47, seed: 67, periodMs: 1230, color: '#CEC9FA', opacity: 0.33, slant: 7 }),
  ],
});
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  writeFileSync(process.argv[2] ?? 'observatory.motion.json', JSON.stringify(createObservatory(), null, 2) + '\n', { flag: 'wx' });
}

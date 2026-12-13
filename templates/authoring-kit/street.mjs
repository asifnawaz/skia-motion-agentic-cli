// Independent child scene using the same kit as observatory.mjs.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { composeScene, glow, rainLayer } from '../../src/authoring-kit.js';

const width = 240, height = 360;
export const createStreet = () => composeScene({
  name: 'Street', width, height, fragments: [
    { nodes: [{ kind: 'roundRect', x: 0, y: 0, width, height, radius: 0, fill: '#102238' }] },
    rainLayer({ id: 'farRain', width, height, tileHeight: 180, count: 34, seed: 7, periodMs: 1430 }),
    { nodes: [
      glow({ x: 120, y: 212, radius: 86, color: '#FFD074' }),
      { kind: 'roundRect', x: 115, y: 189, width: 10, height: 28, radius: 5, fill: '#FFE8B0' },
      { kind: 'roundRect', x: 117, y: 215, width: 6, height: 93, radius: 2, fill: '#283D52' },
    ] },
    rainLayer({ id: 'nearRain', width, height, tileHeight: 180, count: 16, seed: 23, periodMs: 760, length: 24, opacity: 0.37 }),
  ],
});
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  writeFileSync(process.argv[2] ?? 'street.motion.json', JSON.stringify(createStreet(), null, 2) + '\n', { flag: 'wx' });
}

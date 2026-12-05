import { createRequire } from 'node:module';
import { assetRuntime } from '../../src/asset-runtime.js';

// Ordinary app lifecycle/draw unit tests do not require a platform toolchain.
// Integration runs can inject the compiled desktop adapter at the same boundary.
export function installSamplerTestFixture() {
  const previous = globalThis.__skacCreateTrackSamplerV1;
  const addon = process.env.SKAC_TEST_NATIVE_ADDON;
  const ease = [undefined, 'in', 'out', 'inOut', 'hold'];
  globalThis.__skacCreateTrackSamplerV1 = addon
    ? createRequire(import.meta.url)(addon).make
    : (names, triples, offsets) => {
      const tracks = Object.fromEntries(names.map((name, i) => {
        const keys = [];
        for (let j = offsets[i]; j < offsets[i + 1]; j++) {
          const [t, v, code] = triples.slice(j * 3, j * 3 + 3);
          keys.push([t, v, ease[code]]);
        }
        return [name, keys];
      }));
      const { fixture } = assetRuntime().assetClips({ clips: { fixture: { ms: 0, tracks } } }, 'typescript');
      return {
        sampleInto(ms, target) {
          const out = new Float64Array(target);
          if (out.length !== names.length) throw new Error('Invalid fixture buffer size');
          const pose = fixture.play(ms).channels;
          names.forEach((name, i) => { out[i] = pose[name]; });
        },
      };
    };
  return () => {
    if (previous === undefined) delete globalThis.__skacCreateTrackSamplerV1;
    else globalThis.__skacCreateTrackSamplerV1 = previous;
  };
}

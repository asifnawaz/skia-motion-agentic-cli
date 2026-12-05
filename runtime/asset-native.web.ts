import type { Clips } from '../templates/motion/machine';
import type { MotionAsset } from './asset';
import { decodeBase64 } from './base64';
import { trackWasmBytes } from './track-wasm-bytes';

type WasmExports = {
  memory: WebAssembly.Memory;
  __heap_base: WebAssembly.Global;
  sample: (keys: number, offsets: number, count: number, ms: number, output: number) => void;
};
const easings: Record<string, number> = { in: 1, out: 2, inOut: 3, hold: 4 };
const pageSize = 65536;
const maxBytes = 64 * 1024 * 1024;
let module: WebAssembly.Module | undefined;

/** Synchronous like the app loader. Each asset owns one GC-managed Wasm arena. */
export function nativeAssetClips(asset: Pick<MotionAsset, 'clips'>): Clips {
  module ??= new WebAssembly.Module(Uint8Array.from(decodeBase64(trackWasmBytes)));
  const { memory, __heap_base, sample } = new WebAssembly.Instance(module).exports as unknown as WasmExports;
  let cursor = Number(__heap_base.value);
  function allocate(bytes: number) {
    const ptr = cursor;
    cursor = Math.ceil((cursor + bytes) / 8) * 8;
    if (cursor > maxBytes) throw new Error('Skac browser sampler memory limit exceeded');
    if (cursor > memory.buffer.byteLength) memory.grow(Math.ceil((cursor - memory.buffer.byteLength) / pageSize));
    return ptr;
  }

  return Object.fromEntries(Object.entries(asset.clips).map(([name, { ms, reducedAt, tracks }]) => {
    const rows = Object.entries(tracks);
    const keysPtr = allocate(rows.reduce((sum, [, keys]) => sum + keys.length * 24, 0));
    const offsetsPtr = allocate((rows.length + 1) * 4);
    const outPtr = allocate(rows.length * 8);
    const keysView = new Float64Array(memory.buffer);
    const offsetsView = new Uint32Array(memory.buffer, offsetsPtr, rows.length + 1);
    let key = 0;
    const names = rows.map(([channel, keys], index) => {
      offsetsView[index] = key;
      for (const [time, value, ease] of keys) {
        const i = keysPtr / 8 + 3 * key++;
        keysView[i] = time;
        keysView[i + 1] = value;
        keysView[i + 2] = ease === undefined ? 0 : easings[ease] ?? 0;
      }
      return channel;
    });
    offsetsView[rows.length] = key;
    // Memory can move during preparation, but does not grow once the asset is returned.
    let out: Float64Array | undefined;
    return [name, {
      ms, reducedAt,
      play(localMs: number) {
        sample(keysPtr, offsetsPtr, names.length, localMs, outPtr);
        out ??= new Float64Array(memory.buffer, outPtr, names.length);
        const channels: Record<string, number> = {};
        for (let i = 0; i < names.length; i++) channels[names[i]!] = out[i]!;
        return { channels };
      },
    }];
  }));
}

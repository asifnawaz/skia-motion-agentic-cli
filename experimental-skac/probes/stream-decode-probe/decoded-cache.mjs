// Cache immutable, verified input packets, never native drawing objects.
// A budget in decoded bytes bounds input admission, not the engine's object heap.
export function createDecodedCache(neededByWindow, limit = 384 * 1024) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('invalid cache budget');
  let used = 0, peak = 0, hits = 0, parses = 0;
  const entries = new Map();
  function forget(id) {
    const e = entries.get(id);
    if (e) { entries.delete(id); used -= e.size; }
  }
  function next(id, window) {
    const j = neededByWindow.findIndex((set, index) => index > window && set.has(id));
    return j < 0 ? Infinity : j;
  }
  function read(id, bytes, window, decode) {
    const hit = entries.get(id);
    // Replacing/revalidating bytes cannot return decoded data from an older source.
    if (hit && hit.bytes === bytes) {
      hits++;
      if (next(id, window) === Infinity) forget(id);
      return hit.value;
    }
    forget(id);
    const value = decode(bytes);
    parses++;
    const size = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(bytes.length - 4, true);
    const nextUse = next(id, window);
    if (nextUse === Infinity || size > limit || size === 0) return value;
    while (used + size > limit) {
      let coldest;
      for (const [other, e] of entries) {
        const at = next(other, window);
        if (!coldest || at > coldest.at || (at === coldest.at && e.size > coldest.size)) coldest = {id: other, at, size: e.size};
      }
      if (!coldest || coldest.at < nextUse) return value;
      forget(coldest.id);
    }
    used += size;
    peak = Math.max(peak, used);
    entries.set(id, {bytes, value, size});
    return value;
  }
  return { read, forget, clear: () => { entries.clear(); used = 0; }, stats: () => ({ used, peak, hits, parses, entries: entries.size }) };
}

// A draw-only capsule. Plain data travels as one string and non-plain
// Skia handles as one flat array. No change to the asset format.
const CAP = 1024 * 1024;
const NODE_CAP = 100_000;
export function packArtboard(artboard, isHandle) {
  const handles = [];
  const holes = [];
  const seen = new Set();
  const path = [];
  let nodes = 0;
  function encode(value, depth) {
    if (++nodes > NODE_CAP || depth > 80) throw 0;
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number' && Number.isFinite(value) && !Object.is(value,-0)) return value;
    if (value === undefined || Object.is(value,-0)) {
      holes.push([path.slice(), value === undefined ? -1 : -2]);
      return null;
    }
    if (typeof value !== 'object') throw 0;
    if (isHandle(value)) {
      holes.push([path.slice(), handles.push(value)-1]);
      return null;
    }
    if (seen.has(value)) throw 0;
    seen.add(value);
    const array=Array.isArray(value), keys=Object.keys(value);
    if (array ? keys.length !== value.length || keys.some((k,i)=>k!==String(i)) : Object.getPrototypeOf(value)!==Object.prototype) throw 0;
    const out=array?[]:Object.create(null);
    for (const key of keys) {
      path.push(key);
      out[key]=encode(value[key],depth+1);
      path.pop();
    }
    return out;
  }
  try {
    if (artboard===null || typeof artboard!=='object' || isHandle(artboard)) return undefined;
    const value=encode(artboard,0);
    const data=JSON.stringify([value, holes]);
    return data.length<=CAP ? {data,handles} : undefined;
  } catch {return undefined;}
}
export function unpackArtboard(capsule) {
  'worklet';
  const [artboard,holes]=JSON.parse(capsule.data);
  for (const [path,value] of holes) {
    let parent=artboard;
    for(let i=0;i+1<path.length;i++) parent=parent[path[i]];
    parent[path[path.length-1]]=value===-1 ? undefined : value===-2 ? -0 : capsule.handles[value];
  }
  return artboard;
}

// Only encode schema-defined plain geometry arrays. Never stringify a Skia HostObject,
// clip worklet, callback, or the asset as a whole. No rounding.
const geometryKeys = ['clip','commands','vertices','fixedPositions','textureCoords'];
function literal(x) {
  if (Array.isArray(x)) return x.every(literal);
  return typeof x==='string' || (typeof x==='number' && Number.isFinite(x) && !Object.is(x,-0));
}
function encodeNode(node) {
  const out = {...node};
  for (const key of geometryKeys) {
    // This is a draw-only packet, after bounds and prepareAssetDrawing. Static
    // commands remain available on the JS owner; only the prepared native path
    // is read by the draw code. A prepared clip still requires a truthy flag.
    if (key==='commands' && node.kind==='path' && node.preparedPath) { out[key]=[]; continue; }
    if (key==='clip' && node.kind==='group' && node.preparedClip) { out[key]=[]; continue; }
    const v=node[key];
    if (Array.isArray(v) && v.length>=16 && literal(v)) out[key]=JSON.stringify(v);
  }
  if (node.kind==='group') out.children=node.children.map(encodeNode);
  if (node.kind==='mesh' && node.pins) out.pins=node.pins.map(pin=>({...pin,children:pin.children.map(encodeNode)}));
  return out;
}
export function encodeHandoffArtboard(artboard) {
  return {...artboard,nodes:artboard.nodes.map(encodeNode)};
}
function decodeNode(node) {
  'worklet';
  // Local constant avoids capturing an external array each time the job is transferred.
  const keys=['clip','commands','vertices','fixedPositions','textureCoords'];
  for (const key of keys) if (typeof node[key]==='string') node[key]=JSON.parse(node[key]);
  if (node.kind==='group') for (const c of node.children) decodeNode(c);
  if (node.kind==='mesh' && node.pins) for (const pin of node.pins) for (const c of pin.children) decodeNode(c);
}
export function decodeHandoffArtboard(artboard) {
  'worklet';
  for (const node of artboard.nodes) decodeNode(node);
}

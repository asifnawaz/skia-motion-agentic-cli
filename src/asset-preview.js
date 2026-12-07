import { readFileSync, statSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fail } from './util.js';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

let player;
let typeface;
const MIME = { '.mp3': 'mpeg', '.wav': 'wav', '.m4a': 'mp4', '.aac': 'aac' };

/** Read the preview-only sidecar; never put it into a shipped motion asset. */
export function readPreviewAudioTimeline(path, asset, destination, { embeddedOnly = false } = {}) {
  const hint = 'use {"resource":"narration","cues":[{"name":"reveal","ms":300}]} with an input trigger, or replace resource with file or an https url';
  let input;
  try { input = JSON.parse(readFileSync(path, 'utf8')); }
  catch { fail('cannot read audio timeline JSON', hint, { file: path }); }
  const keys = ['resource', 'file', 'url'];
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || Object.keys(input).some((key) => key !== 'cues' && !keys.includes(key))
    || keys.filter((key) => Object.hasOwn(input, key)).length !== 1
    || keys.some((key) => Object.hasOwn(input, key) && (typeof input[key] !== 'string' || !input[key]))
    || !Array.isArray(input.cues)) fail('invalid audio timeline', hint, { file: path });
  if (embeddedOnly && !input.resource) {
    fail('asset video timeline requires an embedded audio resource', 'use a resource name from the selected board, not a local file or URL', { file: path });
  }
  let last = -1;
  const atTime = new Set();
  const cues = input.cues.map((cue, i) => {
    const value = cue && asset.machine.values?.[cue.name];
    if (!cue || typeof cue !== 'object' || typeof cue.name !== 'string' || Object.keys(cue).some((key) => key !== 'name' && key !== 'ms')
      || !Number.isFinite(cue.ms) || cue.ms < 0 || cue.ms < last
      || value?.type !== 'trigger' || value.bind === 'out') {
      fail(`invalid audio timeline cue at index ${i}`, 'use an input trigger with nonnegative, non-decreasing time in milliseconds', { file: path, cue: i });
    }
    if (cue.ms !== last) atTime.clear();
    if (atTime.has(cue.name)) fail(`duplicate audio timeline cue at index ${i}`, 'fire a trigger at most once at one timestamp', { file: path, cue: i });
    atTime.add(cue.name);
    last = cue.ms;
    return { name: cue.name, ms: cue.ms };
  });

  if (input.resource) {
    if (!Object.hasOwn(asset.audio ?? {}, input.resource)) fail('audio resource not found on this artboard', 'choose an existing name from the asset audio map', { file: path });
    return { resource: input.resource, cues };
  }
  if (input.file) {
    const full = resolve(dirname(path), input.file);
    if (full === destination) fail('preview would overwrite its source audio', 'use a different --out path');
    const mime = MIME[extname(full).toLowerCase()];
    if (!mime) fail('unsupported local audio type', 'use a local .mp3, .wav, .m4a or .aac', { file: path });
    let data;
    try {
      const stat = statSync(full);
      if (stat.isFile() && stat.size > 0 && stat.size <= 32 * 1024 * 1024) data = readFileSync(full).toString('base64');
    } catch { /* Use the same actionable message as a missing or empty file. */ }
    if (!data) fail('cannot embed the local audio file', 'use an existing nonempty file up to 32 MiB, or an HTTPS URL', { file: path });
    return { local: `data:audio/${mime};base64,${data}`, cues };
  }
  let url;
  try { url = new URL(input.url); } catch { /* Report an invalid URL below. */ }
  if (url?.protocol !== 'https:' || url.username || url.password) fail('invalid audio timeline URL', 'use HTTPS without embedded credentials', { file: path });
  return { url: url.href, cues };
}


/** Pack the viewer and its source together so the result can open offline. */
export function previewHTML(source, size, reduced, artboard, hostFonts = {}, audioTimeline, durationMs) {
  player ??= buildSync({
    entryPoints: [fileURLToPath(new URL('./asset-preview.ts', import.meta.url))],
    bundle: true,
    write: false,
    target: 'es2022',
  }).outputFiles[0].text;

  const fonts = new URL('../templates/fonts/allo-1.0.3/', import.meta.url);
  typeface ??= {
    data: readFileSync(new URL('Allo-Regular.woff2', fonts)).toString('base64'),
    license: readFileSync(new URL('OFL.txt', fonts), 'utf8'),
  };
  const template = readFileSync(new URL('./asset-preview.html', import.meta.url), 'utf8')
    .replace('/* skac-media-src */', audioTimeline ? `media-src blob:${audioTimeline.url ? ' ' + new URL(audioTimeline.url).origin : ''};` : '')
    .replace('/* skac-ui-font */', `@font-face { font-family: "Allo"; src: url("data:font/woff2;base64,${typeface.data}") format("woff2"); font-style: normal; font-weight: 400 }`);
  const binary = typeof source !== 'string';
  const data = JSON.stringify({
    source: binary ? source.toString('base64') : source, size, reduced, artboard, ...(binary && { binary }),
    ...(Object.keys(hostFonts).length && { hostFonts }),
    ...(audioTimeline && { audioTimeline }), ...(durationMs !== undefined && { durationMs }),
  }).replaceAll('<', '\\u003c');
  const license = JSON.stringify(typeface.license).replaceAll('<', '\\u003c');
  return `${template}<script id="font-license" type="application/json">${license}</script>
<script id="scene" type="application/json">${data}</script>
<script>${player}</script>
</body>
</html>
`;
}

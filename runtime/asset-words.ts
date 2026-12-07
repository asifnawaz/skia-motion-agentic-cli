/** Zero-based logical word ranges, not visual positions. Indices are UTF-16 offsets for SkParagraph. */
export function wordRanges(text: string): [number, number][] {
  'worklet';
  const ranges: [number, number][] = [];
  const matcher = /\S+/gu;
  let found: RegExpExecArray | null;
  while ((found = matcher.exec(text)) !== null) ranges.push([found.index, found.index + found[0].length]);
  return ranges;
}

/** Pick the largest fitting size, down to a quarter point. Even an unfittable label stops at the floor. */
export function fitFontSize(preferred: number, minimum: number, fits: (size: number) => boolean): number {
  'worklet';
  if (minimum >= preferred || fits(preferred)) return preferred;
  if (!fits(minimum)) return minimum;
  let low = 0;
  let high = Math.floor((preferred - minimum) * 4);
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fits(minimum + mid / 4)) low = mid;
    else high = mid - 1;
  }
  return minimum + low / 4;
}

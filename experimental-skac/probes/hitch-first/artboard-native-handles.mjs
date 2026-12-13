const HANDLE_TYPES=new Set(['Path','Paint','Paragraph','Rect','RRect','Image','Shader','TypefaceFontProvider','Picture','Matrix','ImageFilter','MaskFilter','PathEffect','Typeface','RuntimeEffect','RSXform']);
export function isSkiaHandle(value) {
 return HANDLE_TYPES.has(value.__typename__);
}

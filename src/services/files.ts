import { MAX_CHARACTERS } from './json.js';
export async function readJsonFile(file: File): Promise<string> {
  if (file.size > MAX_CHARACTERS) throw new Error('Files must be at most 2 MB (2,000,000 bytes).');
  const source = await file.text();
  // A UTF-8 BOM is a file encoding marker, not part of a JSON document.
  return source.replace(/^\uFEFF/, '');
}
export function downloadJson(output: string): void {
  const url = URL.createObjectURL(new Blob([output], { type: 'application/json;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'formatted.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

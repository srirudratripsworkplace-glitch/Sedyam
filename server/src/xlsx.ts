import { inflateRawSync } from 'node:zlib';

function entries(buffer: Buffer) {
  let end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error('Invalid Excel workbook');
  const count = buffer.readUInt16LE(end + 10); let pos = buffer.readUInt32LE(end + 16); const files = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) throw new Error('Invalid Excel archive');
    const method = buffer.readUInt16LE(pos + 10), size = buffer.readUInt32LE(pos + 24), nameLen = buffer.readUInt16LE(pos + 28), extraLen = buffer.readUInt16LE(pos + 30), commentLen = buffer.readUInt16LE(pos + 32), localPos = buffer.readUInt32LE(pos + 42);
    const name = buffer.toString('utf8', pos + 46, pos + 46 + nameLen); const localName = buffer.readUInt16LE(localPos + 26), localExtra = buffer.readUInt16LE(localPos + 28); const start = localPos + 30 + localName + localExtra; const compressed = buffer.subarray(start, start + size);
    if (name.startsWith('xl/') && name.endsWith('.xml')) files.set(name, (method === 0 ? compressed : inflateRawSync(compressed)).toString('utf8'));
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}
function decode(value: string) { return value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim(); }
function colIndex(ref: string) { const letters = ref.match(/[A-Z]+/)?.[0] || 'A'; return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1; }
export type WorkbookProduct = { division: string; name: string; pack: string; ingredients: string; specification: string; benefits: string; dosage: string; application: string };
export function readProductWorkbook(buffer: Buffer): WorkbookProduct[] {
  const files = entries(buffer); const xml = files.get('xl/worksheets/sheet1.xml'); if (!xml) throw new Error('Detailed Product Catalogue sheet was not found');
  const strings = [...(files.get('xl/sharedStrings.xml') || '').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(m => [...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(t => decode(t[1])).join(''));
  const rows: string[][] = [];
  for (const rowMatch of xml.matchAll(/<row\b[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const rowNumber = Number(rowMatch[1]), row: string[] = [];
    for (const cell of rowMatch[2].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const ref = cell[1].match(/\br="([A-Z]+\d+)"/)?.[1] || ''; const type = cell[1].match(/\bt="([^"]+)"/)?.[1]; const raw = cell[2].match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? [...cell[2].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(t => decode(t[1])).join(''); let value = decode(raw);
      if (type === 's') value = strings[Number(raw)] || '';
      row[colIndex(ref)] = value;
    }
    rows[rowNumber] = row;
  }
  const products: WorkbookProduct[] = [];
  for (const row of rows.slice(5)) {
    const [serial, division, name, pack, ingredients, specification, benefits, dosage, application] = row || [];
    if (!name?.trim() || !division?.trim() || !serial?.trim()) continue;
    products.push({ division: division.trim(), name: name.trim(), pack: pack || '', ingredients: ingredients || '', specification: specification || '', benefits: benefits || '', dosage: dosage || '', application: application || '' });
  }
  if (!products.length) throw new Error('No product rows were found in the detailed catalogue sheet');
  return products;
}

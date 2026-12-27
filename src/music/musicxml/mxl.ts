import { IMPORT_LIMITS } from '../../config';
import { ImportError } from './parse';
import { tr } from '../../i18n';

/**
 * Estrae lo spartito da un file .mxl, cioè un archivio ZIP con dentro un MusicXML.
 * Si legge solo ciò che serve, e la decompressione si ferma al limite di dimensione.
 */

const broken = () => new ImportError('compressed-mxl', tr('Il file .mxl è danneggiato o non contiene uno spartito.'));

interface Entry {
  name: string;
  method: number;
  encrypted: boolean;
  size: number;
  offset: number;
}

function entriesOf(bytes: Uint8Array): Entry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // L'indice dello ZIP sta in fondo, seguito al massimo da 64 KB di commento.
  let end = bytes.length - 22;
  const stop = Math.max(0, end - 0xffff);
  while (end >= stop && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < stop) throw broken();
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const list: Entry[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw broken();
    const nameLength = view.getUint16(at + 28, true);
    list.push({
      name: new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)),
      method: view.getUint16(at + 10, true),
      encrypted: (view.getUint16(at + 8, true) & 1) === 1,
      size: view.getUint32(at + 20, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return list;
}

async function read(bytes: Uint8Array, entry: Entry): Promise<Uint8Array> {
  if (entry.encrypted) throw new ImportError('compressed-mxl', tr('Il file .mxl è protetto da password.'));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(entry.offset, true) !== 0x04034b50) throw broken();
  const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
  if (start + entry.size > bytes.length) throw broken();
  const data = bytes.slice(start, start + entry.size);
  if (entry.method === 0) return data;
  if (entry.method !== 8) throw broken();

  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  // Gli errori di decompressione arrivano dalla lettura, qui sotto.
  writer.write(data).catch(() => undefined);
  writer.close().catch(() => undefined);
  const reader = stream.readable.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > IMPORT_LIMITS.maxFileBytes) {
      void reader.cancel().catch(() => undefined);
      throw new ImportError('too-large', tr('Lo spartito dentro il file .mxl è troppo grande per l’importazione.'));
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export async function unpackMxl(bytes: Uint8Array): Promise<Uint8Array> {
  try {
    const entries = entriesOf(bytes);
    const container = entries.find((e) => e.name === 'META-INF/container.xml');
    let score: Entry | undefined;
    if (container) {
      const xml = new DOMParser().parseFromString(new TextDecoder().decode(await read(bytes, container)), 'application/xml');
      const path = xml.getElementsByTagName('rootfile')[0]?.getAttribute('full-path');
      score = entries.find((e) => e.name === path);
    }
    score ??= entries.find((e) => /\.(musicxml|xml)$/i.test(e.name) && !e.name.startsWith('META-INF/'));
    if (!score) throw broken();
    return await read(bytes, score);
  } catch (err) {
    if (err instanceof ImportError) throw err;
    throw broken();
  }
}

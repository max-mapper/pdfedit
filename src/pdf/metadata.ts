// Document metadata: the trailer's /Info dictionary (title, author, subject, keywords, creator, producer, dates and
// any other keys), XMP metadata streams (/Metadata on the catalog, pages, images, fonts and other objects) and
// applications' private data (/PieceInfo). Finding it, and removing it so that it cannot be recovered: a PDF edited
// incrementally keeps every earlier version of its objects in the file, so removal is followed by a full rewrite of
// only the objects the document still uses (PdfEdit.save after stripMetadata).

import { PDFArray, PDFDict, PDFHexString, PDFName, PDFRef, PDFStream, PDFString, type PDFContext, type PDFObject } from 'pdf-lib';

export type MetadataFound = {
  /** The /Info entries, by key: text values decoded, others as written. */
  info: Record<string, string>;
  /** Objects with an XMP metadata stream (/Metadata). */
  xmp: number;
  /** Objects with applications' private data (/PieceInfo). */
  pieceInfo: number;
};

const METADATA = PDFName.of('Metadata');
const PIECE_INFO = PDFName.of('PieceInfo');

/** Whether there is anything to remove. */
export function hasMetadata(m: MetadataFound): boolean {
  return Object.keys(m.info).length > 0 || m.xmp > 0 || m.pieceInfo > 0;
}

/** Every dictionary in the document's objects, nested ones included (a stream's dictionary too), each once. */
function dictionaries(context: PDFContext): PDFDict[] {
  const out: PDFDict[] = [];
  const seen = new Set<PDFObject>();
  const visit = (o: PDFObject | undefined) => {
    if (!o || seen.has(o)) return;
    seen.add(o);
    if (o instanceof PDFStream) visit(o.dict);
    else if (o instanceof PDFDict) { out.push(o); for (const [, v] of o.entries()) visit(v); }
    else if (o instanceof PDFArray) for (const v of o.asArray()) visit(v);
  };
  for (const [, o] of context.enumerateIndirectObjects()) visit(o);
  return out;
}

function text(o: PDFObject | undefined): string {
  if (o instanceof PDFString || o instanceof PDFHexString) return o.decodeText();
  if (o instanceof PDFName) return o.decodeText();
  return o === undefined ? '' : o.toString();
}

/** The document's metadata (what removeMetadata would remove). */
export function findMetadata(context: PDFContext): MetadataFound {
  const info: Record<string, string> = {};
  const ref = context.trailerInfo.Info;
  const dict = ref instanceof PDFRef ? context.lookup(ref) : ref;
  if (dict instanceof PDFDict) for (const [k, v] of dict.entries()) info[k.decodeText()] = text(v instanceof PDFRef ? context.lookup(v) : v);
  let xmp = 0, pieceInfo = 0;
  for (const d of dictionaries(context)) {
    if (d.has(METADATA)) xmp++;
    if (d.has(PIECE_INFO)) pieceInfo++;
  }
  return { info, xmp, pieceInfo };
}

/** Removes the metadata from the parsed document: the trailer's /Info and every /Metadata and /PieceInfo entry.
 *  The objects they pointed to stay in the context until a save that keeps only the objects in use. Returns what
 *  was there. */
export function removeMetadata(context: PDFContext): MetadataFound {
  const found = findMetadata(context);
  context.trailerInfo.Info = undefined;
  for (const d of dictionaries(context)) { d.delete(METADATA); d.delete(PIECE_INFO); }
  return found;
}

/** The object numbers reachable from these roots (the trailer's /Root and /Info), through every reference. */
export function reachableObjects(context: PDFContext, roots: (PDFObject | undefined)[]): Set<number> {
  const out = new Set<number>();
  const seen = new Set<PDFObject>();
  const stack = roots.filter((r): r is PDFObject => r !== undefined);
  while (stack.length) {
    const o = stack.pop()!;
    if (o instanceof PDFRef) {
      if (out.has(o.objectNumber)) continue;
      out.add(o.objectNumber);
      const v = context.lookup(o);
      if (v) stack.push(v);
      continue;
    }
    if (seen.has(o)) continue;
    seen.add(o);
    if (o instanceof PDFStream) stack.push(o.dict);
    else if (o instanceof PDFDict) for (const [, v] of o.entries()) stack.push(v);
    else if (o instanceof PDFArray) stack.push(...o.asArray());
  }
  return out;
}

/** The found metadata in words, for a report: the /Info keys, then the XMP and private-data counts. */
export function describeMetadata(m: MetadataFound): string {
  const parts: string[] = [];
  const keys = Object.keys(m.info);
  if (keys.length) parts.push(keys.join(', '));
  if (m.xmp) parts.push(`XMP metadata (${m.xmp} object${m.xmp === 1 ? '' : 's'})`);
  if (m.pieceInfo) parts.push(`application data (${m.pieceInfo} object${m.pieceInfo === 1 ? '' : 's'})`);
  return parts.join('; ');
}

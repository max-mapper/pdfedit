// Metadata: found, removed, and not left in the file, after an incremental update that kept an earlier version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { openForEdit } from './edit.ts';
import { findMetadata, describeMetadata } from './metadata.ts';
import { openPdfium } from '../engine/pdfium.ts';

const latin1 = (b: Uint8Array) => Buffer.from(b).toString('latin1');

/** A one-page PDF with /Info and catalog XMP, then an incremental update with a new /Info object (the old one stays
 *  in the file, as metadata tools leave it). */
async function withHistory(): Promise<Uint8Array> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const page = doc.addPage([200, 200]);
  page.drawText('Body text', { x: 20, y: 100, size: 12, font: await doc.embedFont(StandardFonts.Helvetica) });
  const ctx = doc.context;
  ctx.trailerInfo.Info = ctx.register(ctx.obj({ Title: PDFString.of('First Title'), Author: PDFString.of('First Author'), Producer: PDFString.of('Maker 1') }));
  const xmp = ctx.register(ctx.stream('<x:xmpmeta><dc:title>XMP Title</dc:title></x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' }));
  doc.catalog.set(PDFName.of('Metadata'), xmp);
  doc.getPage(0).node.set(PDFName.of('PieceInfo'), ctx.obj({ App: { Private: PDFString.of('App Data') } }));
  const first = await doc.save({ useObjectStreams: false });
  const edit = await openForEdit(first);
  const c = edit.context;
  c.trailerInfo.Info = c.register(c.obj({ Title: PDFString.of('Second Title'), Author: PDFString.of('Second Author') }));
  return edit.save();
}

test('metadata from an incremental update is found; removing it leaves none of its versions in the file', async () => {
  const input = await withHistory();
  for (const s of ['First Title', 'Second Title', 'XMP Title', 'App Data']) assert.ok(latin1(input).includes(s), `the input has ${s}`);
  const edit = await openForEdit(input);
  const found = findMetadata(edit.context);
  assert.deepEqual(found.info, { Title: 'Second Title', Author: 'Second Author' });
  assert.equal(found.xmp, 1);
  assert.equal(found.pieceInfo, 1);
  assert.equal(describeMetadata(found), 'Title, Author; XMP metadata (1 object); application data (1 object)');
  const removed = edit.stripMetadata();
  assert.deepEqual(removed, found);
  const out = edit.save();   // incremental by default: a full rewrite after stripMetadata
  const text = latin1(out);
  for (const s of ['First', 'Second', 'XMP Title', 'App Data', 'Maker 1', '/Metadata', '/PieceInfo', '/Info']) assert.ok(!text.includes(s), `${s} is gone`);
  assert.equal(text.match(/%%EOF/g)?.length, 1, 'one revision');
  // still a sound PDF with its page and text
  const again = await openForEdit(out);
  assert.deepEqual(findMetadata(again.context), { info: {}, xmp: 0, pieceInfo: 0 });
  const P = await openPdfium();
  const d = P.open(out);
  try {
    assert.equal(d.pageCount, 1);
    const pg = d.page(0);
    try { assert.match(pg.chars().map((ch) => ch.unicode).join(''), /Body text/); } finally { pg.close(); }
  } finally { d.close(); }
});

test('a document without metadata is found empty', async () => {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.addPage();
  const edit = await openForEdit(await doc.save());
  assert.deepEqual(findMetadata(edit.context), { info: {}, xmp: 0, pieceInfo: 0 });
});

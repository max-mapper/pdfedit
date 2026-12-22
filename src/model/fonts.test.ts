import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadFonts } from './fonts.ts';

const NOTO = new URL('../../fonts/NotoSans-Regular.ttf', import.meta.url);

test('ensure requests each catalogue file once, shares a load in progress and does not retry a failed one', async () => {
  const calls: string[] = [];
  const bytes = new Uint8Array(await readFile(NOTO));
  const fonts = await loadFonts({}, {
    catalog: async (file) => {
      calls.push(file);
      await new Promise((r) => setTimeout(r, 20));
      if (file === 'missing.ttf') throw new Error('network');
      return bytes;
    },
  });
  const [a, b] = await Promise.all([fonts.ensure(['good.ttf', 'missing.ttf']), fonts.ensure(['good.ttf', 'missing.ttf'])]);
  assert.deepEqual([...a], ['good.ttf']);
  assert.deepEqual([...b], ['good.ttf']);
  const c = await fonts.ensure(['missing.ttf', 'good.ttf']);
  assert.deepEqual([...c], ['good.ttf']);
  assert.deepEqual(calls.sort(), ['good.ttf', 'missing.ttf']);
});

test('parseBoldStyle reads the bold style names; boldStroke and faceBold follow the style', async () => {
  const { parseBoldStyle, boldStroke, faceBold, STROKE_BOLD_WIDTH } = await import('./fonts.ts');
  assert.deepEqual(parseBoldStyle('document'), { kind: 'document' });
  assert.deepEqual(parseBoldStyle('bold'), { kind: 'face', weight: 700 });
  assert.deepEqual(parseBoldStyle('semibold'), { kind: 'face', weight: 600 });
  assert.deepEqual(parseBoldStyle('face:500'), { kind: 'face', weight: 500 });
  assert.deepEqual(parseBoldStyle('stroke'), { kind: 'stroke', width: STROKE_BOLD_WIDTH });
  assert.deepEqual(parseBoldStyle('stroke:0.03'), { kind: 'stroke', width: 0.03 });
  for (const bad of ['', 'heavy', 'face:x', 'face:2000', 'stroke:0', 'stroke:1', 'document:1']) assert.equal(parseBoldStyle(bad), null, bad);
  const stroked = { bold: true, strokeBold: 0.04 }, plain = { bold: true }, regular = { bold: false };
  assert.deepEqual([faceBold(stroked), boldStroke(stroked), faceBold(plain), boldStroke(plain)], [false, 0.04, true, 0]);
  const semi = { kind: 'face', weight: 600 } as const;
  assert.deepEqual([faceBold(stroked, semi), boldStroke(stroked, semi)], [true, 0]);
  const outline = { kind: 'stroke', width: 0.05 } as const;
  assert.deepEqual([faceBold(plain, outline), boldStroke(plain, outline), boldStroke(stroked, outline), boldStroke(regular, outline)], [false, 0.05, 0.04, 0]);
});

test('a new bold weight drops the bold substitutes only', async () => {
  const fonts = await loadFonts();
  const c = { id: 'x', family: 'f', match: 'exact' as const };
  fonts.setSubstitute('F', 'latn', true, c);
  fonts.setSubstitute('F', 'latn', false, c);
  fonts.setBoldStyle({ kind: 'stroke', width: 0.04 });       // the bold face's weight is still 700
  assert.ok(fonts.substituteFor('F', 'latn', true));
  fonts.setBoldStyle({ kind: 'face', weight: 600 });
  assert.equal(fonts.substituteFor('F', 'latn', true), undefined);
  assert.ok(fonts.substituteFor('F', 'latn', false));
});

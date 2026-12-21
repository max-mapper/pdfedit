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

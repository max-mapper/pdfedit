// Font substitution applied to a document: for every document font that edited text is
// set in, the best catalogue face the registry can load, per script (Latin or Japanese text) and weight. Runs in
// that font are then laid out (and exported) in it instead of the generic Noto face. Names, descriptor flags and
// weights go into the matcher; no text or font data leaves the machine. A face from a Google Fonts family is
// downloaded by its URL (src/fonts/google.ts).
import type { Doc, LaidBox, Page } from '../model/types.ts';
import { catalogFaceId, hasCjk, parseCatalogFaceId, type FontRegistry } from '../model/fonts.ts';
import { suggestSubstitutes, type Suggestion } from './substitute.ts';

export type SubstitutionRow = { font: string; script: 'latn' | 'jpan'; bold: boolean; family: string; face: string; match: Suggestion['match'] };

/** Why a laid box may not be written when only exact matches are allowed (null: it may): a run set in a face that
 *  is not the exact match of its own document font (a fallback face, a face picked by hand, or text in a script the
 *  font's family does not cover), or a glyph the face lacks. */
export function inexactFace(laid: LaidBox, fonts: FontRegistry): string | null {
  for (const l of laid.lines) for (const r of l.runs) {
    if (!r.glyphs.length) continue;
    const from = r.font.from;
    const name = r.font.name.replace(/#vertical$/, '');
    const exact = !!from && (['latn', 'jpan'] as const).some((s) => [false, true].some((b) => {
      const c = fonts.substituteFor(from, s, b);
      return c?.match === 'exact' && c.id === name;
    }));
    if (!exact) return from ? `no exact match for its font (${from}) for this text` : 'its font is not the document\'s own';
    if (r.glyphs.some((g) => g.gid === 0)) return `its font (${from}) has no glyph for some of this text`;
  }
  return null;
}

/** Chooses and loads a substitute for each (document font, script, weight) the edited runs need. Returns what it chose. */
/** `all`: every box's fonts (not only edited ones), for Latin and Japanese text and both weights, so an editor can
 *  resolve any run however it is edited (the editor app runs this on each page as it arrives, and its worker before
 *  export: the choice depends only on the font name and the available files, so both make the same one). */
export async function prepareSubstitutes(doc: Doc, fonts: FontRegistry, opts: { pages?: number[]; limit?: number; all?: boolean } = {}): Promise<SubstitutionRow[]> {
  type Need = { font: string; script: 'latn' | 'jpan'; bold: boolean; italic: boolean; serif: boolean; program?: { upem: number; revision: number } };
  const needs = new Map<string, Need>();
  // pages not read yet (an editor reads a page when it is first shown) are empty slots: they have nothing to set
  const pages = (opts.pages ? opts.pages.map((i) => doc.pages[i]) : Array.from(doc.pages)).filter((p): p is Page => !!p);
  for (const page of pages) for (const b of page.boxes) {
    if (!b.edited && !opts.all) continue;
    for (const p of b.paragraphs) for (const r of p.runs) {
      const name = r.font.source === 'document' ? r.font.name : r.font.from;
      if (!name || (!opts.all && !r.text.trim())) continue;
      const combos: ['latn' | 'jpan', boolean][] = opts.all ? [['latn', false], ['latn', true], ['jpan', false], ['jpan', true]] : [[hasCjk(r.text) ? 'jpan' : 'latn', fonts.faceBold(r)]];
      for (const [script, bold] of combos) {
        const key = `${name}\u0000${script}\u0000${bold}`;
        if (!needs.has(key) && !fonts.substituteFor(name, script, bold)) needs.set(key, { font: name, script, bold, italic: r.italic, serif: r.font.serif, program: page.fonts?.[name] });
      }
    }
  }
  // faces the user picked from the catalogue: loaded too, so a worker lays them out (and exports them) as drawn
  const picked = new Set<string>();
  for (const page of pages) for (const b of page.boxes) for (const p of b.paragraphs) for (const r of p.runs) {
    const c = r.font.source === 'shipped' ? parseCatalogFaceId(r.font.name) : null;
    if (c) picked.add(c.file);
  }
  if (picked.size) await fonts.ensure([...picked]);
  const rows: SubstitutionRow[] = [];
  for (const n of needs.values()) {
    const sugg = suggestSubstitutes({
      name: n.font, script: n.script, weight: n.bold ? 700 : 400,
      flags: (n.serif ? 2 : 0) | (n.italic ? 64 : 0) | (n.bold ? 1 << 18 : 0),
      ...(n.program ? { upem: n.program.upem, revision: n.program.revision } : {}),
    }, { limit: opts.limit ?? 5, ...(n.bold && fonts.boldStyle.kind === 'face' ? { weight: fonts.boldStyle.weight } : {}) });
    // the best suggestion whose file the registry can load (fonts/ in Node, the app's own files in a browser)
    const ok = await fonts.ensure(sugg.map((s) => s.file));
    const best = sugg.find((s) => ok.has(s.file));
    if (!best) continue;
    const id = catalogFaceId(best.file, best.variations);
    fonts.setSubstitute(n.font, n.script, n.bold, { id, family: best.family, match: best.match });
    rows.push({ font: n.font, script: n.script, bold: n.bold, family: best.family, face: id, match: best.match });
  }
  return rows;
}

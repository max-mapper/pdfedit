// The Google Fonts library as matcher families: a document font named for a Google Fonts family that the catalogue
// does not hold (Inter, Roboto, Lato, …) is set in that family, the same design and the same advance widths. The
// index (src/fonts/google-index.ts) is part of the build; a family's font file is fetched from the google/fonts
// repository at the index's commit only when a document needs it, and only its URL is requested.
//
// File names are 'google/<licence>/<family dir>/<file>' (google/ofl/inter/Inter[opsz,wght].ttf), so the registry and
// the app can tell them from catalogue files.

import type { Classification, Family, FontFileSpec, Licence, Script } from './catalog.ts';
import { GOOGLE_FONTS_INDEX, GOOGLE_FONTS_INDEX_COMMIT } from './google-index.ts';

export const GOOGLE_FILE_PREFIX = 'google/';

const CLASS: Record<string, Classification> = { s: 'sans', r: 'serif', m: 'mono', d: 'display', h: 'script' };
const LICENCE: Record<string, Licence> = { ofl: 'OFL-1.1', apache: 'Apache-2.0', ufl: 'UFL-1.0' };
const LICENCE_FILE: Record<string, string> = { ofl: 'OFL.txt', apache: 'LICENSE.txt', ufl: 'UFL.txt' };

/** A family name as the matcher compares it: lower-case letters and digits only (Open Sans → opensans). */
export const familyKey = (name: string): string => name.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g, '');

const num = (s: string): number | [number, number] => {
  const [a, b] = s.split('-').map(Number);
  return b === undefined ? a : [a, b];
};

let byKey: Map<string, Family> | null = null;
let byFile: Map<string, Family> | null = null;

function load(): void {
  if (byKey) return;
  byKey = new Map();
  byFile = new Map();
  for (const line of GOOGLE_FONTS_INDEX.split('\n')) {
    if (!line) continue;
    const [name, dir, cat, scripts, psFamily, files] = line.split('|');
    const licence = dir.slice(0, dir.indexOf('/'));
    const specs: FontFileSpec[] = files.split(' ').map((f) => {
      const [file, weight, width, italic] = f.split(':');
      return {
        file: `${GOOGLE_FILE_PREFIX}${dir}/${file}`, src: { kind: 'url', url: repoUrl(`${dir}/${file}`) }, bytes: 0,
        weight: num(weight), ...(width ? { width: num(width) } : {}), italic: italic === 'i',
      };
    });
    const sc: Script[] = [];
    // a family without Latin is still the best face for text in its own script (Thai, Arabic, …)
    if (scripts.includes('l') || !scripts.includes('j')) sc.push('latn');
    if (scripts.includes('j')) sc.push('jpan');
    const cls = CLASS[cat] ?? 'sans';
    const fam: Family = {
      id: `google:${familyKey(name)}`, name, classification: cls, scripts: sc, pitch: cls === 'mono' ? 'fixed' : 'proportional',
      licence: LICENCE[licence] ?? 'OFL-1.1', licenceSrc: { kind: 'url', url: repoUrl(`${dir}/${LICENCE_FILE[licence] ?? 'OFL.txt'}`) },
      tier: 'google', files: specs,
    };
    for (const k of [familyKey(name), psFamily ? familyKey(psFamily) : '']) if (k && !byKey.has(k)) byKey.set(k, fam);
    for (const s of specs) byFile.set(s.file, fam);
  }
}

/** The Google Fonts family whose name is this key (familyKey), if any. */
export function googleFamily(key: string): Family | undefined {
  load();
  return byKey!.get(key);
}

/** The Google Fonts family a 'google/…' file belongs to. */
export function googleFamilyOfFile(file: string): Family | undefined {
  if (!file.startsWith(GOOGLE_FILE_PREFIX)) return undefined;
  load();
  return byFile!.get(file);
}

/** Where a 'google/…' file is fetched from (the google/fonts repository at the index's commit); null for any other. */
export function googleFileUrl(file: string): string | null {
  return file.startsWith(GOOGLE_FILE_PREFIX) ? repoUrl(file.slice(GOOGLE_FILE_PREFIX.length)) : null;
}

function repoUrl(path: string): string {
  return `https://raw.githubusercontent.com/google/fonts/${GOOGLE_FONTS_INDEX_COMMIT}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

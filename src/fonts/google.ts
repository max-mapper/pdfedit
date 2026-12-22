// The Google Fonts library as matcher families: a document font named for a Google Fonts family that the catalogue
// does not hold (Inter, Roboto, Lato, …) is set in that family, the same design and the same advance widths. The
// index (src/fonts/google-index.ts) is part of the build; a family's font file is fetched from the google/fonts
// repository at the index's commit only when a document needs it, and only its URL is requested.
//
// File names are 'google/<licence>/<family dir>/<file>' (google/ofl/inter/Inter[opsz,wght].ttf), so the registry and
// the app can tell them from catalogue files.
//
// Earlier releases (RELEASES): a document whose embedded program is an older release of a family (Inter 3,
// unitsPerEm 2816, where the index has Inter 4, 2048) gets that release, from the google/fonts commit that last had
// it, so new text has the same outlines as the old. Their files are 'google/<licence>/<family dir>/<version>/<file>'.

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

/** An earlier release of a family, told apart by its unitsPerEm and major version. */
type Release = { key: string; version: string; upem: number; major: number; commit: string; dir: string; files: string };
const RELEASES: Release[] = [
  // Inter 3.019 (google/fonts until Inter 4.001); its default instance is Inter 3.19 Regular, outline for outline
  { key: 'inter', version: '3.019', upem: 2816, major: 3, commit: '2423d2aef61d0fc4cc2487b2482a006cc63108a3', dir: 'ofl/inter', files: 'Inter[slnt,wght].ttf:100-900' },
];

/** The release of a Google Fonts family a document's embedded program comes from, when it is not the index's:
 *  the same family (name, classification, licence) with that release's files. */
export function googleRelease(fam: Family, program: { upem: number; revision: number } | undefined): Family {
  if (!program || fam.tier !== 'google') return fam;
  const r = RELEASES.find((x) => `google:${x.key}` === fam.id && x.upem === program.upem && Math.floor(program.revision) === x.major);
  if (!r) return fam;
  const files: FontFileSpec[] = r.files.split(' ').map((f) => {
    const [file, weight, width, italic] = f.split(':');
    return {
      file: `${GOOGLE_FILE_PREFIX}${r.dir}/${r.version}/${file}`, src: { kind: 'url', url: repoUrlAt(r.commit, `${r.dir}/${file}`) }, bytes: 0,
      weight: num(weight), ...(width ? { width: num(width) } : {}), italic: italic === 'i',
    };
  });
  return { ...fam, id: `${fam.id}@${r.version}`, files, licenceSrc: { kind: 'url', url: repoUrlAt(r.commit, `${r.dir}/OFL.txt`) } };
}

/** The release a 'google/…' file belongs to, with the file's path in google/fonts; null for the index's files. */
function releaseOfFile(file: string): { r: Release; path: string } | null {
  for (const r of RELEASES) {
    const pre = `${GOOGLE_FILE_PREFIX}${r.dir}/${r.version}/`;
    if (file.startsWith(pre)) return { r, path: `${r.dir}/${file.slice(pre.length)}` };
  }
  return null;
}

/** The Google Fonts family a 'google/…' file belongs to. */
export function googleFamilyOfFile(file: string): Family | undefined {
  if (!file.startsWith(GOOGLE_FILE_PREFIX)) return undefined;
  load();
  const rel = releaseOfFile(file);
  if (rel) {
    const fam = byKey!.get(rel.r.key);
    return fam ? googleRelease(fam, { upem: rel.r.upem, revision: rel.r.major }) : undefined;
  }
  return byFile!.get(file);
}

/** Where a 'google/…' file is fetched from (the google/fonts repository at the index's commit, or at its release's
 *  commit); null for any other. */
export function googleFileUrl(file: string): string | null {
  if (!file.startsWith(GOOGLE_FILE_PREFIX)) return null;
  const rel = releaseOfFile(file);
  return rel ? repoUrlAt(rel.r.commit, rel.path) : repoUrl(file.slice(GOOGLE_FILE_PREFIX.length));
}

function repoUrl(path: string): string {
  return repoUrlAt(GOOGLE_FONTS_INDEX_COMMIT, path);
}

function repoUrlAt(commit: string, path: string): string {
  return `https://raw.githubusercontent.com/google/fonts/${commit}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

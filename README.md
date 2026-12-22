# pdfedit

A PDF text editor that runs in the browser. PDFium, built to WebAssembly, reads and draws each page. pdfedit finds the paragraph boxes and lets you edit the text in each box. The text reflows inside its own box. It saves real, searchable text. When a PDF uses a font from Google Fonts, such as Inter, pdfedit downloads that font and uses it for the new text. Text in a font with no exact match cannot be edited, so it stays as it is, unless you tick Substitute fonts: then it is set in the closest open font. Bold text is drawn as the document draws it (a bold face, or the regular face with an outline), or, as you choose, in a bold or semibold face or with an outline. Re-render all text sets every editable box anew, so all the text is drawn the same way. Remove metadata takes the title, author, dates, XMP and other metadata out of the exported file and writes it in full, so the old values are not left in it (`node bin/pdfedit.ts metadata <in.pdf> --remove <out.pdf>` does the same on the command line). Only the edited text is removed from the page, and the new text is added as a new layer. You can also move, resize, turn, group, reorder and delete pictures and shapes, and add images.

**Demo:** https://max-mapper.github.io/pdfedit/ (open a PDF or try the sample, double-click a paragraph, edit, export). Press `?` for help.

## Run

```bash
npm ci
npm run fonts        # default fonts into fonts/ (not committed)
npm test
npm run app:dev      # the editor at http://localhost:5181
```

## Command line

```bash
node bin/pdfedit.ts detect in.pdf --pages 1,3
node bin/pdfedit.ts replace in.pdf out.pdf --table pairs.json
```

`pairs.json` lists exact paragraph replacements: `{"old text": "new text"}`.

Node 24 runs the TypeScript directly. Module contracts are in `docs/CONTRACTS.md`.

## Licence

CC BY-SA 4.0 (see `LICENSE`). Commercial use is allowed with credit to pdfedit by max-mapper; changed versions are shared under the same licence.

// Reads nothing. Writes ../assets/fonts/savetokens-arrow.otf: a face with one glyph,
// U+2192, that has no outline and no width (see ".arr-ch" in assets/site.css for why).
//
// Needs opentype.js, which this repo does not install. Run once from this folder:
//   npm i --no-save opentype.js
//   node build-arrow-face.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import opentype from "opentype.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const blank = (name, unicode) => new opentype.Glyph({ name, unicode, advanceWidth: 0, path: new opentype.Path() });
const font = new opentype.Font({
  familyName: "Savetokens Arrow",
  styleName: "Regular",
  unitsPerEm: 1000,
  ascender: 800,
  descender: -200,
  glyphs: [blank(".notdef", 0), blank("arrowright", 0x2192)],
});
const out = join(HERE, "..", "assets", "fonts", "savetokens-arrow.otf");
writeFileSync(out, Buffer.from(font.toArrayBuffer()));
console.log(out, Buffer.from(font.toArrayBuffer()).length, "bytes");

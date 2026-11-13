// Copies the resources pdf.js loads at runtime from the installed
// pdfjs-dist package into public/pdfjs/, where the browser can fetch them
// (lib/pdf-setup.ts points pdf.js there). Runs before `next dev` and
// `next build`, so they always match the installed version.
//
// - wasm/: decoders for CCITT fax and JBIG2 images (scanned documents) and
//   JPEG 2000. Without them, pdf.js silently skips those images: a scanner's
//   PDF lost all of its text.
// - cmaps/: character maps for CJK fonts that aren't embedded.
// - standard_fonts/: the 14 standard PDF fonts, when not embedded.
// - iccs/: color profile used for CMYK images.
import { cpSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules", "pdfjs-dist");
const target = join(root, "public", "pdfjs");

rmSync(target, { recursive: true, force: true });
for (const dir of ["wasm", "cmaps", "standard_fonts", "iccs"]) {
  cpSync(join(source, dir), join(target, dir), { recursive: true });
}
console.log("pdf.js resources copied to public/pdfjs/");

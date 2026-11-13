import { GlobalWorkerOptions } from "pdfjs-dist";

GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

// Where pdf.js fetches the resources it loads on demand (copied there by
// scripts/copy-pdfjs-assets.mjs). Absolute URLs: the requests come from the
// worker, whose own URL is somewhere under /_next/.
export function pdfjsResourceOptions() {
  const base = `${window.location.origin}/pdfjs/`;
  return {
    wasmUrl: `${base}wasm/`,
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    iccUrl: `${base}iccs/`,
  };
}

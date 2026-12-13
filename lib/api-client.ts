import type { EditResponse, PageStructure, SignatureResponse, UploadResponse } from "./types";

const BASE = "/api";

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}: ${body}`);
  }
  return res.json() as Promise<T>;
}

// Files go up as the raw request body, not multipart: the backend reads it
// straight into memory with a size cap, instead of a multipart parser that
// spools large parts to a temporary file on disk.
export async function uploadDocument(file: File): Promise<UploadResponse> {
  const res = await fetch(`${BASE}/documents`, {
    method: "POST",
    headers: { "Content-Type": "application/pdf" },
    body: file,
  });
  return json(res);
}

// Frees the server-side copy right away instead of waiting for it to expire.
// `keepalive` lets the request outlive the page when called from `pagehide`.
export function deleteDocument(documentId: string): void {
  fetch(`${BASE}/documents/${documentId}`, { method: "DELETE", keepalive: true }).catch(() => {});
}

export async function getPageStructure(documentId: string, pageIndex: number): Promise<PageStructure> {
  const res = await fetch(`${BASE}/documents/${documentId}/pages/${pageIndex}/structure`);
  return json(res);
}

export async function editBlock(
  documentId: string,
  pageIndex: number,
  blockId: string,
  text: string,
): Promise<EditResponse> {
  const res = await fetch(`${BASE}/documents/${documentId}/pages/${pageIndex}/blocks/${blockId}/edit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  return json(res);
}

export async function addSignature(
  documentId: string,
  pageIndex: number,
  file: Blob,
  bbox: [number, number, number, number],
): Promise<SignatureResponse> {
  const [x0, y0, x1, y1] = bbox;
  const query = new URLSearchParams({ x0: String(x0), y0: String(y0), x1: String(x1), y1: String(y1) });
  const res = await fetch(`${BASE}/documents/${documentId}/pages/${pageIndex}/signature?${query}`, {
    method: "POST",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
  return json(res);
}

export async function fetchDocumentBytes(documentId: string): Promise<Uint8Array> {
  const res = await fetch(`${BASE}/documents/${documentId}/file`);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return new Uint8Array(await res.arrayBuffer());
}

export function documentDownloadUrl(documentId: string): string {
  return `${BASE}/documents/${documentId}/file`;
}

export async function undo(documentId: string): Promise<{ can_undo: boolean; can_redo: boolean }> {
  const res = await fetch(`${BASE}/documents/${documentId}/undo`, { method: "POST" });
  return json(res);
}

export async function redo(documentId: string): Promise<{ can_undo: boolean; can_redo: boolean }> {
  const res = await fetch(`${BASE}/documents/${documentId}/redo`, { method: "POST" });
  return json(res);
}

/** Real redaction: everything under `rects` (PDF points) is deleted from the
 * file, then painted black. */
export async function redactAreas(
  documentId: string,
  pageIndex: number,
  rects: [number, number, number, number][],
): Promise<{ redacted: number }> {
  const res = await fetch(`${BASE}/documents/${documentId}/pages/${pageIndex}/redact`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rects }),
  });
  return json(res);
}

/** Strips metadata, XMP, attachments, invisible text… from the whole document.
 * `removed` lists what was found (keys like "metadata.author", "xmp"). */
export async function sanitizeDocument(documentId: string): Promise<{ removed: string[] }> {
  const res = await fetch(`${BASE}/documents/${documentId}/sanitize`, { method: "POST" });
  return json(res);
}

export interface ReplaceResult {
  replaced: number;
  lines: number;
  pages: number[];
  truncated: boolean;
  font_substituted: boolean;
}

/** Find & replace across the whole document, as one undo step. */
export async function replaceText(
  documentId: string,
  find: string,
  replace: string,
  options: { matchCase: boolean; wholeWord: boolean },
): Promise<ReplaceResult> {
  const res = await fetch(`${BASE}/documents/${documentId}/replace`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ find, replace, match_case: options.matchCase, whole_word: options.wholeWord }),
  });
  return json(res);
}

export interface InspectReport {
  page_count: number;
  pages_inspected: number;
  hidden_text: { page: number; text: string }[];
  unapplied_redactions: number;
  invisible_text_chars: number;
  invisible_text_samples: { page: number; text: string }[];
  metadata: Record<string, string>;
  has_xmp: boolean;
  versions: number;
  attachments: string[];
  annotations: Record<string, number>;
}

/** Read-only check of what a PDF hides; the file is not kept. */
export async function inspectPdf(file: File): Promise<InspectReport> {
  const res = await fetch(`${BASE}/inspect`, {
    method: "POST",
    headers: { "Content-Type": "application/pdf" },
    body: file,
  });
  return json(res);
}

/** Several files in one raw request body (backend/app/bundles.py): the
 * manifest's length on 4 bytes, the manifest as JSON (with `files`, the
 * size of each file), then the files back to back. */
export function bundle(manifest: Record<string, unknown>, files: Blob[]): Blob {
  const head = new TextEncoder().encode(JSON.stringify({ ...manifest, files: files.map((f) => f.size) }));
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, head.length);
  return new Blob([length, head, ...files], { type: "application/octet-stream" });
}

/** A page of the merged PDF: which file, which page (0-based), and the
 * clockwise rotation to add (0, 90, 180 or 270). */
export type MergePage = [file: number, page: number, rotation: number];

/** Merges `pages`, in that order, into one PDF. Nothing is kept server-side. */
export async function mergePdfs(files: Blob[], pages: MergePage[]): Promise<{ pdf: Blob; pageCount: number }> {
  const res = await fetch(`${BASE}/merge`, { method: "POST", body: bundle({ pages }, files) });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}: ${body}`);
  }
  return { pdf: await res.blob(), pageCount: Number(res.headers.get("X-Page-Count")) || 0 };
}

export type CompressionLevel = "light" | "recommended" | "strong";

/** Compresses a PDF. `optimized: false` means it couldn't be made smaller
 * at that level: `pdf` is then the original. Nothing is kept server-side. */
export async function compressPdf(file: Blob, level: CompressionLevel): Promise<{ pdf: Blob; optimized: boolean }> {
  const res = await fetch(`${BASE}/compress?level=${level}`, {
    method: "POST",
    headers: { "Content-Type": "application/pdf" },
    body: file,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}: ${body}`);
  }
  return { pdf: await res.blob(), optimized: res.headers.get("X-Optimized") !== "0" };
}

export type PageSize = "a4" | "letter" | "fit";
export type Margin = "none" | "small";

/** Images (JPEG or PNG, already normalized by the browser) to a PDF, one per
 * page, in order; `rotations` are clockwise. Nothing is kept server-side. */
export async function imagesToPdf(
  images: Blob[],
  rotations: number[],
  page: PageSize,
  margin: Margin,
): Promise<{ pdf: Blob; pageCount: number }> {
  const res = await fetch(`${BASE}/images-to-pdf`, { method: "POST", body: bundle({ rotations, page, margin }, images) });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}: ${body}`);
  }
  return { pdf: await res.blob(), pageCount: Number(res.headers.get("X-Page-Count")) || 0 };
}

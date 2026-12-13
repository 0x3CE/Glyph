"use client";

import { useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import { SortableGrid } from "@/components/SortableGrid";
import { ToolResult } from "@/components/ToolResult";
import { imagesToPdf } from "@/lib/api-client";
import type { Margin, PageSize } from "@/lib/api-client";
import { formatSize } from "@/lib/format";
import { getDictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n";

// Images to PDF: drop photos or scans, put them in order, rotate or remove
// some, pick a page size and margins, create the PDF (POST
// /api/images-to-pdf, nothing kept). Each image is prepared here first:
// the browser applies the photo's EXIF orientation, reads formats the
// server doesn't (WebP, GIF…), and scales down huge photos, so the PDF looks
// exactly like the previews and only JPEG or PNG is sent. iPhone photos
// (HEIC) are read natively by Safari only; elsewhere, a libheif decoder
// compiled to WebAssembly (the heic-to package) takes over, downloaded only
// when such a photo shows up.

// Same limits as the backend (IMAGES_MAX_FILES, MAX_MERGE_MB).
const MAX_IMAGES = 30;
const MAX_TOTAL_BYTES = 50 * 1024 * 1024;
// Longest side kept: an A4 page printed at about 250 dpi.
const MAX_SIDE = 3000;
const JPEG_QUALITY = 0.85;

interface ImageItem {
  key: string;
  name: string;
  blob: Blob; // normalized JPEG or PNG
  url: string; // preview
  rotation: number; // clockwise: 0, 90, 180, 270
}

interface Result {
  pdf: Blob;
  url: string;
  pageCount: number;
}

// HEIF brands found after "ftyp" at the start of the file: HEIC photos from
// iPhones (heic, heix, mif1…), HEVC image sequences.
const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"]);

/** By name, type, or content: an iPhone photo renamed to .jpg is still HEIC. */
async function isHeif(file: File): Promise<boolean> {
  if (/\.hei[cf]$/i.test(file.name) || /^image\/hei[cf]/.test(file.type)) return true;
  const head = new Uint8Array(await file.slice(4, 12).arrayBuffer());
  const text = String.fromCharCode(...head);
  return text.startsWith("ftyp") && HEIF_BRANDS.has(text.slice(4));
}

/** The image decoded, with its orientation applied. */
async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (error) {
    if (!(await isHeif(file))) throw error;
    // Not Safari: decode the HEIC photo here (libheif applies its rotation),
    // as a high-quality JPEG the browser can then read like any other.
    const { heicTo } = await import("heic-to");
    const jpeg = await heicTo({ blob: file, type: "image/jpeg", quality: 0.95 });
    return createImageBitmap(jpeg, { imageOrientation: "from-image" });
  }
}

/** The image as the browser shows it (orientation applied), at most
 * MAX_SIDE pixels long, re-encoded as PNG (kept for PNGs: transparency,
 * sharp text) or JPEG (everything else, HEIC included). */
async function normalize(file: File): Promise<Blob> {
  const bitmap = await decode(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  const png = file.type === "image/png";
  if (!png) {
    // JPEG has no transparency: transparent areas become white, not black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, png ? "image/png" : "image/jpeg", JPEG_QUALITY),
  );
  if (!blob) throw new Error("encoding failed");
  return blob;
}

export function ImagesWorkbench({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const im = t.images;
  const [items, setItems] = useState<ImageItem[]>([]);
  const [pageSize, setPageSize] = useState<PageSize>("a4");
  const [margin, setMargin] = useState<Margin>("small");
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [dragging, setDragging] = useState(false);
  const nextId = useRef(0);
  const urls = useRef(new Set<string>());

  useEffect(() => {
    const urlSet = urls.current;
    return () => urlSet.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const invalidate = () => {
    setErrors([]);
    setResult(null);
  };

  const addFiles = async (list: FileList | File[]) => {
    invalidate();
    setLoading(true);
    const problems: string[] = [];
    const added: ImageItem[] = [];
    let count = items.length;
    let bytes = items.reduce((sum, i) => sum + i.blob.size, 0);
    for (const file of Array.from(list)) {
      if (count >= MAX_IMAGES) {
        problems.push(im.tooMany(MAX_IMAGES));
        break;
      }
      let blob: Blob;
      try {
        blob = await normalize(file);
      } catch {
        problems.push(im.unsupported(file.name));
        continue;
      }
      if (bytes + blob.size > MAX_TOTAL_BYTES) {
        problems.push(im.tooLarge(formatSize(MAX_TOTAL_BYTES, locale)));
        break;
      }
      const url = URL.createObjectURL(blob);
      urls.current.add(url);
      added.push({ key: `i${nextId.current++}`, name: file.name, blob, url, rotation: 0 });
      count++;
      bytes += blob.size;
    }
    setItems((prev) => [...prev, ...added]);
    setErrors(problems);
    setLoading(false);
  };

  const move = (from: number, to: number) => {
    invalidate();
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };
  const rotate = (key: string) => {
    invalidate();
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, rotation: (i.rotation + 90) % 360 } : i)));
  };
  const remove = (key: string) => {
    invalidate();
    setItems((prev) => prev.filter((i) => i.key !== key));
  };

  const create = async () => {
    if (!items.length || working) return;
    invalidate();
    setWorking(true);
    try {
      const { pdf, pageCount } = await imagesToPdf(
        items.map((i) => i.blob),
        items.map((i) => i.rotation),
        pageSize,
        margin,
      );
      const url = URL.createObjectURL(pdf);
      urls.current.add(url);
      setResult({ pdf, url, pageCount: pageCount || items.length });
    } catch (e) {
      const message = (e as Error).message;
      setErrors([
        message.startsWith("413")
          ? im.tooLarge(formatSize(MAX_TOTAL_BYTES, locale))
          : message.startsWith("503")
            ? im.busy
            : im.failed,
      ]);
    } finally {
      setWorking(false);
    }
  };

  const dropHandlers = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files);
    },
  };

  const filePicker = (label: string, className: string) => (
    <label className={className}>
      {label}
      <input
        type="file"
        accept="image/*,.heic,.heif"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) void addFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </label>
  );

  if (!items.length) {
    return (
      <div className="tool-start">
        <div className={`dropzone seo-dropzone ${dragging ? "dropzone-active" : ""}`} {...dropHandlers}>
          <div className="dropzone-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none">
              <rect x="4" y="5" width="16" height="14" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
              <path d="m4 16 4.5-4.5 3.5 3.5 2.5-2.5L20 18" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
              <circle cx="15.5" cy="9.5" r="1.5" fill="currentColor" />
            </svg>
          </div>
          <p className="dropzone-title">{loading ? im.loading : im.dropTitle}</p>
          <p className="dropzone-sub">{im.or}</p>
          {filePicker(im.choose, "btn btn-accent")}
          <p className="seo-dropzone-hint">{im.privacyHint}</p>
        </div>
        {errors.map((error) => (
          <p key={error} className="merge-error" role="alert">
            {error}
          </p>
        ))}
      </div>
    );
  }

  return (
    <div className={`merge-workbench ${dragging ? "is-dropping" : ""}`} {...dropHandlers}>
      <div className="merge-toolbar">
        <span className="merge-summary">{im.summary(items.length)}</span>
        <div className="merge-toolbar-actions">
          {filePicker(loading ? im.loading : im.addMore, "btn btn-ghost")}
          <button type="button" className="btn btn-ghost" onClick={() => (invalidate(), setItems([]))} disabled={working}>
            {im.clear}
          </button>
          <button type="button" className="btn btn-accent" onClick={create} disabled={working || loading}>
            {working ? im.working : im.submit}
          </button>
        </div>
      </div>

      <div className="images-options">
        <label>
          {im.pageSize}
          <select
            value={pageSize}
            onChange={(e) => {
              invalidate();
              setPageSize(e.target.value as PageSize);
            }}
          >
            {(["a4", "letter", "fit"] as const).map((value) => (
              <option key={value} value={value}>
                {im.pageSizes[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {im.margin}
          <select
            value={margin}
            onChange={(e) => {
              invalidate();
              setMargin(e.target.value as Margin);
            }}
          >
            {(["none", "small"] as const).map((value) => (
              <option key={value} value={value}>
                {im.margins[value]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {errors.map((error) => (
        <p key={error} className="merge-error" role="alert">
          {error}
        </p>
      ))}

      {result && (
        <ToolResult locale={locale} pdf={result.pdf} url={result.url} fileName={im.fileName}>
          {im.result(result.pageCount, formatSize(result.pdf.size, locale))}
        </ToolResult>
      )}

      <p className="merge-hint">{im.reorderHint}</p>

      <SortableGrid
        items={items}
        getKey={(i) => i.key}
        getLabel={(i, index) => `${index + 1}. ${i.name}`}
        label={im.gridLabel}
        movedMessage={im.moved}
        onMove={move}
        renderItem={(i, index) => (
          <div className="merge-card">
            <div className="merge-thumb">
              <img
                src={i.url}
                alt=""
                draggable={false}
                className={i.rotation % 180 ? "is-sideways" : undefined}
                style={i.rotation ? { transform: `rotate(${i.rotation}deg)` } : undefined}
              />
            </div>
            <div className="merge-card-footer">
              <span className="merge-page-number" title={i.name}>
                {index + 1}. {i.name}
              </span>
              <button type="button" className="merge-icon-btn" onClick={() => rotate(i.key)} aria-label={im.rotate} title={im.rotate}>
                ↻
              </button>
              <button type="button" className="merge-icon-btn" onClick={() => remove(i.key)} aria-label={im.remove} title={im.remove}>
                ×
              </button>
            </div>
          </div>
        )}
      />
      <p className="seo-dropzone-hint">{im.privacyHint}</p>
    </div>
  );
}

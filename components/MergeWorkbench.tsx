"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import { getDocument } from "pdfjs-dist";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import { SortableGrid } from "@/components/SortableGrid";
import { mergePdfs } from "@/lib/api-client";
import type { MergePage } from "@/lib/api-client";
import { getDictionary, localePath } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n";
import { pdfjsResourceOptions } from "@/lib/pdf-setup";
import { setPendingUpload } from "@/lib/pending-upload";

// Merging PDFs: drop several files, put their pages in any order (mixing
// files), rotate or remove some, then merge. Previews are rendered here
// with pdf.js; the files only go to the server when the user merges
// (POST /api/merge, nothing kept there).

// Same limits as the backend (MAX_MERGE_MB, MERGE_MAX_FILES, MERGE_MAX_PAGES).
const MAX_FILES = 20;
const MAX_TOTAL_BYTES = 50 * 1024 * 1024;
const MAX_PAGES = 500;
// Longest side of a preview, in CSS pixels (rendered at twice that).
const THUMB_SIZE = 150;
// One color per file, to tell pages apart once mixed.
const FILE_COLORS = ["#3d2fe0", "#c2410c", "#0f766e", "#a21caf", "#b45309", "#1d4ed8", "#be123c", "#4d7c0f"];

interface SourceFile {
  id: string;
  letter: string;
  color: string;
  file: File;
}

interface PageItem {
  key: string;
  fileId: string;
  page: number; // 0-based in its file
  rotation: number; // extra clockwise rotation: 0, 90, 180, 270
}

interface OpenDoc {
  doc: PDFDocumentProxy;
  // pdf.js frees a document through the task that loaded it.
  task: PDFDocumentLoadingTask;
}

interface MergeResult {
  url: string;
  blob: Blob;
  pageCount: number;
}

const thumbKey = (p: PageItem) => `${p.fileId}:${p.page}:${p.rotation}`;

function formatSize(bytes: number, locale: Locale): string {
  const fr = locale === "fr";
  const [value, unit] = bytes < 1024 * 1024 ? [bytes / 1024, fr ? "Ko" : "KB"] : [bytes / 1024 / 1024, fr ? "Mo" : "MB"];
  return `${value.toLocaleString(fr ? "fr-FR" : "en-US", { maximumFractionDigits: 1 })} ${unit}`;
}

const isPdf = (file: File) => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

export function MergeWorkbench({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const m = t.merge;
  const router = useRouter();
  const [sources, setSources] = useState<SourceFile[]>([]);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<MergeResult | null>(null);
  const [dragging, setDragging] = useState(false);

  const docs = useRef(new Map<string, OpenDoc>());
  const nextId = useRef(0);
  const requested = useRef(new Set<string>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const urls = useRef(new Set<string>());

  // Free the previews and the pdf.js documents when leaving the page.
  useEffect(() => {
    const docMap = docs.current;
    const urlSet = urls.current;
    return () => {
      urlSet.forEach((url) => URL.revokeObjectURL(url));
      docMap.forEach(({ task }) => void task.destroy());
    };
  }, []);

  // Render missing previews one at a time, in page order.
  useEffect(() => {
    for (const item of pages) {
      const key = thumbKey(item);
      if (requested.current.has(key)) continue;
      requested.current.add(key);
      queue.current = queue.current.then(async () => {
        const doc = docs.current.get(item.fileId)?.doc;
        if (!doc) return;
        try {
          const page = await doc.getPage(item.page + 1);
          const natural = page.getViewport({ scale: 1, rotation: (page.rotate + item.rotation) % 360 });
          const scale = (THUMB_SIZE * 2) / Math.max(natural.width, natural.height);
          const viewport = page.getViewport({ scale, rotation: (page.rotate + item.rotation) % 360 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await page.render({ canvas, viewport }).promise;
          const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          urls.current.add(url);
          setThumbs((prev) => ({ ...prev, [key]: url }));
        } catch {
          // The file was removed meanwhile, or this page can't be drawn:
          // the card keeps its placeholder, merging still works.
        }
      });
    }
  }, [pages]);

  const invalidate = () => {
    setErrors([]);
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  const addFiles = async (list: FileList | File[]) => {
    invalidate();
    const problems: string[] = [];
    let count = sources.length;
    let bytes = sources.reduce((sum, s) => sum + s.file.size, 0);
    let pageTotal = pages.length;
    const added: SourceFile[] = [];
    const addedPages: PageItem[] = [];
    setLoading(true);
    for (const file of Array.from(list)) {
      if (!isPdf(file)) {
        problems.push(m.notPdf(file.name));
        continue;
      }
      if (count >= MAX_FILES) {
        problems.push(m.tooManyFiles(MAX_FILES));
        break;
      }
      if (bytes + file.size > MAX_TOTAL_BYTES) {
        problems.push(m.tooLarge(formatSize(MAX_TOTAL_BYTES, locale)));
        break;
      }
      const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), ...pdfjsResourceOptions() });
      let doc: PDFDocumentProxy;
      try {
        doc = await task.promise;
      } catch (e) {
        void task.destroy();
        problems.push((e as Error).name === "PasswordException" ? m.password(file.name) : m.unreadable(file.name));
        continue;
      }
      if (pageTotal + doc.numPages > MAX_PAGES) {
        void task.destroy();
        problems.push(m.tooManyPages(MAX_PAGES));
        break;
      }
      const n = nextId.current++;
      const source: SourceFile = {
        id: `f${n}`,
        letter: String.fromCharCode(65 + (n % 26)),
        color: FILE_COLORS[n % FILE_COLORS.length],
        file,
      };
      docs.current.set(source.id, { doc, task });
      added.push(source);
      for (let page = 0; page < doc.numPages; page++) {
        addedPages.push({ key: `${source.id}-${page}`, fileId: source.id, page, rotation: 0 });
      }
      count++;
      bytes += file.size;
      pageTotal += doc.numPages;
    }
    setSources((prev) => [...prev, ...added]);
    setPages((prev) => [...prev, ...addedPages]);
    setErrors(problems);
    setLoading(false);
  };

  const dropSource = (fileId: string) => {
    void docs.current.get(fileId)?.task.destroy();
    docs.current.delete(fileId);
    setSources((prev) => prev.filter((s) => s.id !== fileId));
  };

  const removePage = (key: string) => {
    invalidate();
    const removed = pages.find((p) => p.key === key);
    const rest = pages.filter((p) => p.key !== key);
    setPages(rest);
    // A file with no page left has nothing to contribute.
    if (removed && !rest.some((p) => p.fileId === removed.fileId)) dropSource(removed.fileId);
  };

  const removeFile = (fileId: string) => {
    invalidate();
    setPages((prev) => prev.filter((p) => p.fileId !== fileId));
    dropSource(fileId);
  };

  const rotatePage = (key: string) => {
    invalidate();
    setPages((prev) => prev.map((p) => (p.key === key ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));
  };

  const movePage = (from: number, to: number) => {
    invalidate();
    setPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const clearAll = () => {
    invalidate();
    setPages([]);
    sources.forEach((s) => dropSource(s.id));
  };

  const merge = async () => {
    if (!pages.length || working) return;
    invalidate();
    setWorking(true);
    // Only the files that still have pages, in order of first use.
    const used: string[] = [];
    for (const p of pages) if (!used.includes(p.fileId)) used.push(p.fileId);
    const files = used.map((id) => sources.find((s) => s.id === id)!.file);
    const plan: MergePage[] = pages.map((p) => [used.indexOf(p.fileId), p.page, p.rotation]);
    try {
      const { pdf, pageCount } = await mergePdfs(files, plan);
      setResult({ url: URL.createObjectURL(pdf), blob: pdf, pageCount: pageCount || pages.length });
    } catch (e) {
      const message = (e as Error).message;
      setErrors([
        message.startsWith("413")
          ? m.tooLarge(formatSize(MAX_TOTAL_BYTES, locale))
          : message.startsWith("503")
            ? m.busy
            : m.failed,
      ]);
    } finally {
      setWorking(false);
    }
  };

  const openInEditor = () => {
    if (!result) return;
    setPendingUpload(new File([result.blob], m.fileName, { type: "application/pdf" }), "edit");
    router.push(localePath(locale, "/editor"));
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files);
  };
  const dropHandlers = {
    onDragOver: (e: DragEvent) => {
      // Files only: not the page cards being reordered.
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop,
  };

  const filePicker = (label: string, className: string) => (
    <label className={className}>
      {label}
      <input
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) void addFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </label>
  );

  const sourceOf = (fileId: string) => sources.find((s) => s.id === fileId);

  if (!pages.length) {
    return (
      <div className="merge-start">
        <div className={`dropzone seo-dropzone ${dragging ? "dropzone-active" : ""}`} {...dropHandlers}>
          <div className="dropzone-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none">
              <path
                d="M8 4h8M6 8h12M5 12h14v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7Z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <p className="dropzone-title">{loading ? m.loading : m.dropTitle}</p>
          <p className="dropzone-sub">{m.or}</p>
          {filePicker(m.choose, "btn btn-accent")}
          <p className="seo-dropzone-hint">{m.privacyHint}</p>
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
        <span className="merge-summary">{m.summary(pages.length, sources.length)}</span>
        <div className="merge-toolbar-actions">
          {filePicker(loading ? m.loading : m.addMore, "btn btn-ghost")}
          <button type="button" className="btn btn-ghost" onClick={clearAll} disabled={working}>
            {m.clear}
          </button>
          <button type="button" className="btn btn-accent" onClick={merge} disabled={working || loading}>
            {working ? m.working : m.submit}
          </button>
        </div>
      </div>

      <ul className="merge-files">
        {sources.map((s) => (
          <li key={s.id}>
            <span className="merge-badge" style={{ background: s.color }}>
              {s.letter}
            </span>
            <span className="merge-file-name">{s.file.name}</span>
            <button
              type="button"
              className="merge-icon-btn"
              onClick={() => removeFile(s.id)}
              aria-label={m.removeFile(s.file.name)}
              title={m.removeFile(s.file.name)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>

      {errors.map((error) => (
        <p key={error} className="merge-error" role="alert">
          {error}
        </p>
      ))}

      {result && (
        <div className="merge-result" role="status">
          <p>{m.result(result.pageCount, formatSize(result.blob.size, locale))}</p>
          <div className="merge-result-actions">
            <a className="btn btn-accent" href={result.url} download={m.fileName}>
              {m.download}
            </a>
            <button type="button" className="btn btn-ghost" onClick={openInEditor}>
              {m.openInEditor}
            </button>
          </div>
        </div>
      )}

      <p className="merge-hint">{m.reorderHint}</p>

      <SortableGrid
        items={pages}
        getKey={(p) => p.key}
        getLabel={(p) => `${m.pageLabel(sourceOf(p.fileId)?.letter ?? "?", p.page + 1)}, ${sourceOf(p.fileId)?.file.name ?? ""}`}
        label={m.gridLabel}
        movedMessage={m.moved}
        onMove={movePage}
        renderItem={(p) => {
          const source = sourceOf(p.fileId);
          const url = thumbs[thumbKey(p)];
          return (
            <div className="merge-card" style={{ borderColor: source?.color }}>
              <div className="merge-thumb">
                {url ? <img src={url} alt="" draggable={false} /> : <span className="spinner merge-spinner" />}
              </div>
              <div className="merge-card-footer">
                <span className="merge-badge" style={{ background: source?.color }}>
                  {source?.letter}
                </span>
                <span className="merge-page-number">p. {p.page + 1}</span>
                <button
                  type="button"
                  className="merge-icon-btn"
                  onClick={() => rotatePage(p.key)}
                  aria-label={m.rotate}
                  title={m.rotate}
                >
                  ↻
                </button>
                <button
                  type="button"
                  className="merge-icon-btn"
                  onClick={() => removePage(p.key)}
                  aria-label={m.removePage}
                  title={m.removePage}
                >
                  ×
                </button>
              </div>
            </div>
          );
        }}
      />
      <p className="seo-dropzone-hint">{m.privacyHint}</p>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { ToolResult } from "@/components/ToolResult";
import { UploadDropzone } from "@/components/UploadDropzone";
import { compressPdf } from "@/lib/api-client";
import type { CompressionLevel } from "@/lib/api-client";
import { formatSize } from "@/lib/format";
import { getDictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n";

// Compressing a PDF: pick a file, a level, compress; try another level on
// the same file without picking it again. POST /api/compress, nothing kept.

const MAX_BYTES = 20 * 1024 * 1024; // the backend's MAX_UPLOAD_MB
const LEVELS: CompressionLevel[] = ["light", "recommended", "strong"];

interface Result {
  level: CompressionLevel;
  pdf: Blob;
  url: string;
  optimized: boolean;
}

export function CompressWorkbench({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const c = t.compress;
  const [file, setFile] = useState<File | null>(null);
  const [level, setLevel] = useState<CompressionLevel>("recommended");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  // Free the previous result's download link.
  useEffect(() => () => void (result && URL.revokeObjectURL(result.url)), [result]);

  const pick = (picked: File) => {
    setResult(null);
    setError(null);
    if (picked.size > MAX_BYTES) return setError(c.tooLarge);
    setFile(picked);
  };

  const compress = async () => {
    if (!file || working) return;
    setWorking(true);
    setError(null);
    setResult(null);
    try {
      const { pdf, optimized } = await compressPdf(file, level);
      setResult({ level, pdf, url: URL.createObjectURL(pdf), optimized });
    } catch (e) {
      const message = (e as Error).message;
      setError(
        message.startsWith("413")
          ? c.tooLarge
          : message.startsWith("503")
            ? c.busy
            : message.includes("password")
              ? c.password
              : message.includes("too heavy")
                ? c.tooHeavy
                : c.failed,
      );
    } finally {
      setWorking(false);
    }
  };

  if (!file) {
    return (
      <div className="tool-start">
        <UploadDropzone
          locale={locale}
          intent="edit"
          title={c.dropTitle}
          or={c.or}
          choose={c.choose}
          hint={c.hint}
          onFile={pick}
        />
        {error && (
          <p className="merge-error" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }

  const percent = result ? Math.round((1 - result.pdf.size / file.size) * 100) : 0;

  return (
    <div className="merge-workbench compress-workbench">
      <div className="merge-toolbar">
        <span className="merge-summary">
          {file.name} · {formatSize(file.size, locale)}
        </span>
        <label className="btn btn-ghost">
          {c.changeFile}
          <input
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(e) => {
              const picked = e.target.files?.[0];
              if (picked) pick(picked);
              e.target.value = "";
            }}
          />
        </label>
      </div>

      <fieldset className="compress-levels" disabled={working}>
        <legend className="visually-hidden">{c.levelLabel}</legend>
        {LEVELS.map((value) => (
          <label key={value} className={`compress-level ${level === value ? "is-selected" : ""}`}>
            <input
              type="radio"
              name="compression-level"
              value={value}
              checked={level === value}
              onChange={() => {
                setLevel(value);
                setResult(null);
              }}
            />
            <span className="compress-level-name">{c.levels[value].name}</span>
            <span className="compress-level-text">{c.levels[value].text}</span>
          </label>
        ))}
      </fieldset>

      <div className="merge-toolbar-actions">
        <button type="button" className="btn btn-accent" onClick={compress} disabled={working}>
          {working ? c.working : c.submit}
        </button>
      </div>

      {error && (
        <p className="merge-error" role="alert">
          {error}
        </p>
      )}
      {result &&
        (result.optimized ? (
          <ToolResult locale={locale} pdf={result.pdf} url={result.url} fileName={c.fileName(file.name)}>
            {c.result(formatSize(file.size, locale), formatSize(result.pdf.size, locale), percent)}
          </ToolResult>
        ) : (
          <p className="compress-optimal" role="status">
            {c.alreadyOptimal}
          </p>
        ))}
    </div>
  );
}

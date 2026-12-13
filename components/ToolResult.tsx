"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { getDictionary, localePath } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n";
import { setPendingUpload } from "@/lib/pending-upload";

/** What a tool produced (merged, compressed, converted PDF): a summary
 * line, a download link, and a button that opens it in the editor. */
export function ToolResult({
  locale,
  pdf,
  url,
  fileName,
  children,
}: {
  locale: Locale;
  pdf: Blob;
  url: string;
  fileName: string;
  children: ReactNode;
}) {
  const t = getDictionary(locale).toolResult;
  const router = useRouter();
  const openInEditor = () => {
    setPendingUpload(new File([pdf], fileName, { type: "application/pdf" }), "edit");
    router.push(localePath(locale, "/editor"));
  };
  return (
    <div className="merge-result" role="status">
      <p>{children}</p>
      <div className="merge-result-actions">
        <a className="btn btn-accent" href={url} download={fileName}>
          {t.download}
        </a>
        <button type="button" className="btn btn-ghost" onClick={openInEditor}>
          {t.openInEditor}
        </button>
      </div>
    </div>
  );
}

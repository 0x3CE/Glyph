import type { Locale } from "./i18n/config";

/** "3,4 Mo" / "3.4 MB", "820 Ko" / "820 KB". */
export function formatSize(bytes: number, locale: Locale): string {
  const fr = locale === "fr";
  const [value, unit] = bytes < 1024 * 1024 ? [bytes / 1024, fr ? "Ko" : "KB"] : [bytes / 1024 / 1024, fr ? "Mo" : "MB"];
  return `${value.toLocaleString(fr ? "fr-FR" : "en-US", { maximumFractionDigits: 1 })} ${unit}`;
}

"""Making a PDF smaller, in three levels.

Measured on real-sized documents (see docs/DECISIONS.md, "Compression") :
MuPDF only ever downsamples an image by a power of two (a 300 dpi scan
aimed at 150 dpi stays at 300 dpi, just recompressed: slower and barely
smaller), hence targets just under a halving (144 dpi) or a quartering
(72 dpi) of the usual 300 dpi.
"""

from __future__ import annotations

import io

import pymupdf

from .types import EncryptedPdfError

# Image settings per level; "light" leaves images alone.
LEVELS: dict[str, dict | None] = {
    "light": None,
    # Screen and everyday printing: 300 dpi images become 150 dpi.
    "recommended": {"dpi_threshold": 200, "dpi_target": 144, "quality": 75},
    # Sending by email: 300 dpi images become 75 dpi, stronger JPEG.
    "strong": {"dpi_threshold": 100, "dpi_target": 72, "quality": 55},
}


def compress_pdf(pdf_bytes: bytes, level: str) -> bytes:
    """The PDF, rewritten at `level`. Never touches text or vector content."""
    settings = LEVELS[level]
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    if doc.needs_pass:
        raise EncryptedPdfError("password-protected PDFs are not supported -- please remove the password first")
    if settings:
        doc.rewrite_images(
            **settings,
            lossy=True,
            lossless=True,
            # Black-and-white images are left alone: in scanned documents they
            # carry the text itself (fax-compressed masks over a background
            # photo), and JPEG would blur it for no gain -- they're tiny.
            bitonal=False,
            color=True,
            gray=True,
        )
    buf = io.BytesIO()
    # garbage=4: drop unused objects and merge duplicates; use_objstms packs
    # small objects into compressed streams. Both lossless.
    doc.save(buf, garbage=4, deflate=True, clean=True, use_objstms=1)
    return buf.getvalue()

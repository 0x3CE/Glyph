"""Building a new PDF out of pages of other PDFs: merge, reorder, rotate.

The pages come as an explicit list `(source index, page index, rotation)`,
in the order the user arranged them, so merging, reordering and deleting
pages (just leaving them out) are all the same operation.
"""

from __future__ import annotations

import pymupdf

from .types import EncryptedPdfError

ROTATIONS = (0, 90, 180, 270)


def _runs(pages: list[tuple[int, int, int]]) -> list[tuple[int, int, int, int]]:
    """Groups consecutive pages of the same source, in order and with the
    same rotation, into (source, first page, last page, rotation) runs: one
    `insert_pdf` call per run instead of per page, so a run's shared
    resources (fonts, images) are copied once."""
    runs: list[list[int]] = []
    for source, page, rotation in pages:
        last = runs[-1] if runs else None
        if last and last[0] == source and last[2] + 1 == page and last[3] == rotation:
            last[2] = page
        else:
            runs.append([source, page, page, rotation])
    return [tuple(run) for run in runs]  # type: ignore[misc]


def assemble_pages(sources: list[bytes], pages: list[tuple[int, int, int]]) -> pymupdf.Document:
    """A new document made of `pages`, each `(source index, page index,
    extra rotation)`, the rotation being 0, 90, 180 or 270 degrees
    clockwise, added to the page's own."""
    docs = []
    for raw in sources:
        doc = pymupdf.open(stream=raw, filetype="pdf")
        if doc.needs_pass:
            raise EncryptedPdfError("password-protected PDFs are not supported -- please remove the password first")
        docs.append(doc)

    out = pymupdf.open()
    for source, first, last, rotation in _runs(pages):
        if not 0 <= source < len(docs):
            raise IndexError("file not found")
        src = docs[source]
        if not (0 <= first <= last < src.page_count):
            raise IndexError("page not found")
        if rotation not in ROTATIONS:
            raise ValueError("rotation must be 0, 90, 180 or 270")
        start = out.page_count
        # final=0 keeps PyMuPDF's map of objects already copied from this
        # source between calls: a font or image shared by pages that end up
        # far apart (pages reversed, interleaved with another file) is
        # copied once, not once per run.
        out.insert_pdf(src, from_page=first, to_page=last, final=0)
        if rotation:
            for index in range(start, out.page_count):
                page = out[index]
                page.set_rotation((page.rotation + rotation) % 360)
    return out

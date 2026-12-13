"""Turning images into a PDF, one image per page.

The browser has already normalized every image (components/ImagesWorkbench):
EXIF orientation applied, HEIC/WebP/GIF converted, very large photos scaled
down, so only JPEG and PNG get here.
"""

from __future__ import annotations

import pymupdf

PAGE_SIZES = {"a4": (595.28, 841.89), "letter": (612.0, 792.0)}
MARGINS = {"none": 0.0, "small": 28.35}  # 1 cm
# "fit": a page with the image's own proportions, its long side as long as A4's.
FIT_LONG_SIDE = 841.89


class UnsupportedImageError(ValueError):
    """Not a JPEG or PNG image, or one that can't be decoded."""


def _is_supported(data: bytes) -> bool:
    return data.startswith(b"\xff\xd8\xff") or data.startswith(b"\x89PNG\r\n\x1a\n")


def images_to_pdf(images: list[bytes], rotations: list[int], page_size: str, margin: str) -> pymupdf.Document:
    """One page per image, in order. `rotations` are clockwise (0, 90, 180,
    270), as the user turned them; `page_size` is "a4", "letter" or "fit".
    On A4 and Letter, the page turns to landscape for a landscape image."""
    m = MARGINS[margin]
    out = pymupdf.open()
    for data, rotation in zip(images, rotations, strict=True):
        if not _is_supported(data):
            raise UnsupportedImageError("only JPEG and PNG images are accepted")
        try:
            pix = pymupdf.Pixmap(data)
        except Exception as e:  # noqa: BLE001 - any decoding failure
            raise UnsupportedImageError("the image could not be decoded") from e
        width, height = (pix.height, pix.width) if rotation in (90, 270) else (pix.width, pix.height)
        if page_size == "fit":
            ratio = height / width
            inner_w, inner_h = (FIT_LONG_SIDE, FIT_LONG_SIDE * ratio) if width >= height else (FIT_LONG_SIDE / ratio, FIT_LONG_SIDE)
            page_w, page_h = inner_w + 2 * m, inner_h + 2 * m
        else:
            page_w, page_h = PAGE_SIZES[page_size]
            if width > height:
                page_w, page_h = page_h, page_w
        page = out.new_page(width=page_w, height=page_h)
        # Centered, proportions kept. PyMuPDF turns counterclockwise.
        page.insert_image(
            pymupdf.Rect(m, m, page_w - m, page_h - m),
            stream=data,
            rotate=(360 - rotation) % 360,
            keep_proportion=True,
        )
    return out

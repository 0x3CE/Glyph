"""Several files in one raw request body, without multipart.

Uploads are read straight into memory (main._read_body) rather than through
Starlette's multipart parser, which spools large parts to temporary files on
disk. A request that carries several files (merging PDFs) uses this small
framing instead:

    4 bytes   length L of the manifest, unsigned big-endian
    L bytes   manifest, UTF-8 JSON, with "files": the size of each file
    rest      the files, back to back, in the manifest's order

Built by the frontend in lib/api-client.ts (`bundle`).
"""

from __future__ import annotations

import json
from typing import Any

MAX_MANIFEST_BYTES = 64 * 1024


class BundleError(ValueError):
    """The body isn't a well-formed bundle."""


def parse_bundle(raw: bytes) -> tuple[dict[str, Any], list[bytes]]:
    """(manifest, files). Checks the framing only: the manifest's other
    fields are the caller's to validate."""
    if len(raw) < 4:
        raise BundleError("missing manifest length")
    length = int.from_bytes(raw[:4], "big")
    if length == 0 or length > MAX_MANIFEST_BYTES or 4 + length > len(raw):
        raise BundleError("invalid manifest length")
    try:
        manifest = json.loads(raw[4 : 4 + length].decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as e:
        raise BundleError("manifest is not valid JSON") from e
    if not isinstance(manifest, dict):
        raise BundleError("manifest must be an object")
    sizes = manifest.get("files")
    if not isinstance(sizes, list) or not sizes or not all(isinstance(s, int) and s > 0 for s in sizes):
        raise BundleError("manifest.files must list positive sizes")
    offset = 4 + length
    if offset + sum(sizes) != len(raw):
        raise BundleError("file sizes don't match the body")
    files = []
    for size in sizes:
        files.append(raw[offset : offset + size])
        offset += size
    return manifest, files

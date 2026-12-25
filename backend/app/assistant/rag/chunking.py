"""Load and chunk the Markdown knowledge pack.

Strategy (documents are short, structured policy pages):

1. Split each file into sections at Markdown headings.
2. Inside a section, group lines into blocks: a Markdown table is one block
   (so header + rows are never separated), every other line is its own block.
3. Pack blocks into chunks of at most ``max_chars``; when a table has to be
   split, the header row is repeated in each piece.
4. Prefix each chunk with "Document: <title> > <section>" so the chunk keeps
   its context when retrieved alone, and attach metadata.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from pathlib import Path

# Files that are not knowledge: the pack README and the evaluation question
# set (ingesting the latter would make questions retrieve themselves).
EXCLUDED_FILES = {"README.md", "10_rag_evaluation_questions.md"}

DOCUMENT_TYPES = {
    "01_ticket_lifecycle.md": "policy",
    "02_priority_and_sla.md": "policy",
    "03_roles_and_access.md": "policy",
    "04_comments_and_handover.md": "guide",
    "05_ticket_creation_and_triage.md": "guide",
    "06_troubleshooting.md": "guide",
    "07_faq.md": "faq",
    "08_assistant_boundaries.md": "assistant_policy",
    "09_fictional_products.md": "product",
}
KB_VERSION = "1.0"

_HEADING = re.compile(r"^(#{1,6})\s+(.*)$")


@dataclass
class Chunk:
    id: str
    text: str
    metadata: dict[str, str | int | bool] = field(default_factory=dict)


def _blocks(lines: list[str]) -> list[list[str]]:
    blocks: list[list[str]] = []
    table: list[str] = []
    for line in lines:
        if line.lstrip().startswith("|"):
            table.append(line)
            continue
        if table:
            blocks.append(table)
            table = []
        if line.strip():
            blocks.append([line])
    if table:
        blocks.append(table)
    return blocks


def _split_table(table: list[str], budget: int) -> list[str]:
    header = (
        table[:2]
        if len(table) > 1 and set(table[1].replace("|", "").strip()) <= set("-: ")
        else table[:1]
    )
    rows = table[len(header) :]
    pieces: list[str] = []
    current = list(header)
    for row in rows:
        if len("\n".join(current + [row])) > budget and len(current) > len(header):
            pieces.append("\n".join(current))
            current = list(header)
        current.append(row)
    pieces.append("\n".join(current))
    return pieces


def chunk_markdown(text: str, source: str, max_chars: int = 700) -> list[Chunk]:
    """Split one Markdown document into context-prefixed chunks."""
    lines = text.splitlines()
    title = source
    sections: list[tuple[str, list[str]]] = []
    current_heading = ""
    current: list[str] = []
    for line in lines:
        match = _HEADING.match(line)
        if match:
            if current:
                sections.append((current_heading, current))
            if match.group(1) == "#" and title == source:
                title = match.group(2).strip()
            current_heading = match.group(2).strip()
            current = []
        else:
            current.append(line)
    if current:
        sections.append((current_heading, current))

    chunks: list[Chunk] = []
    for heading, body in sections:
        prefix = f"Document: {title}" + (
            f" > {heading}" if heading and heading != title else ""
        )
        budget = max(200, max_chars - len(prefix) - 1)
        pieces: list[str] = []
        buffer: list[str] = []
        for block in _blocks(body):
            block_text = "\n".join(block)
            if block[0].lstrip().startswith("|") and len(block_text) > budget:
                if buffer:
                    pieces.append("\n".join(buffer))
                    buffer = []
                pieces.extend(_split_table(block, budget))
                continue
            if buffer and len("\n".join(buffer + [block_text])) > budget:
                pieces.append("\n".join(buffer))
                buffer = []
            buffer.append(block_text)
        if buffer:
            pieces.append("\n".join(buffer))

        for piece in pieces:
            chunk_text = f"{prefix}\n{piece}"
            index = len(chunks)
            digest = hashlib.sha256(chunk_text.encode()).hexdigest()[:16]
            chunks.append(
                Chunk(
                    id=f"{source}:{index}:{digest}",
                    text=chunk_text,
                    metadata={
                        "source": source,
                        "title": title,
                        "section": heading or title,
                        "chunk_index": index,
                        "document_type": DOCUMENT_TYPES.get(source, "other"),
                        "version": KB_VERSION,
                        "synthetic": True,
                    },
                )
            )
    return chunks


def load_knowledge_base(directory: Path, max_chars: int = 700) -> list[Chunk]:
    """Load every Markdown document in ``directory`` (except excluded files)."""
    if not directory.is_dir():
        raise FileNotFoundError(f"Knowledge base directory not found: {directory}")
    chunks: list[Chunk] = []
    for path in sorted(directory.glob("*.md")):
        if path.name in EXCLUDED_FILES:
            continue
        chunks.extend(
            chunk_markdown(path.read_text(encoding="utf-8"), path.name, max_chars)
        )
    return chunks

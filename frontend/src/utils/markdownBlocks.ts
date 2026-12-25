/** Split a reply into Markdown blocks: paragraphs, lists, quotes and tables. */
export type Block =
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "quote"; text: string }
  | { kind: "table"; header: string[]; rows: string[][] };

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isSeparator(line: string): boolean {
  return /^\s*\|?[\s:-]+(\|[\s:-]+)+\|?\s*$/.test(line);
}

export function parseBlocks(text: string): Block[] {
  const lines = text.split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith("|")) {
      const table: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|"))
        table.push(lines[i++]);
      const body = table.filter((row) => !isSeparator(row));
      blocks.push({
        kind: "table",
        header: cells(body[0]),
        rows: body.slice(1).map(cells),
      });
      continue;
    }
    if (/^\s*[-*] /.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*] /.test(lines[i]))
        items.push(lines[i++].replace(/^\s*[-*] /, ""));
      blocks.push({ kind: "ul", items });
      continue;
    }
    if (line.startsWith("> ")) {
      blocks.push({ kind: "quote", text: line.slice(2) });
    } else if (line.trim()) {
      blocks.push({ kind: "p", text: line });
    }
    i += 1;
  }
  return blocks;
}

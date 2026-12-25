import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Tooltip from "@mui/material/Tooltip";
import { Fragment, type ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";

import { documentTitle } from "../../utils/assistantLabels";
import { parseBlocks } from "../../utils/markdownBlocks";

const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[[\w.-]+\.md\]|#\d+\b)/g;

/** Bold, knowledge-base citations ([file.md]) and ticket links (#123). */
function renderInline(
  text: string,
  inverted: boolean,
  cited: Set<string> = new Set(),
): ReactNode[] {
  return text.split(INLINE).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (/^\*[^*\s][^*]*\*$/.test(part)) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    if (/^\[[\w.-]+\.md\]$/.test(part)) {
      const source = part.slice(1, -1);
      // Show each source once per reply; models sometimes cite every bullet.
      if (cited.has(source)) return null;
      cited.add(source);
      return (
        <Tooltip key={index} title={source}>
          <Box
            component="span"
            sx={{
              px: 0.75,
              py: 0.1,
              mx: 0.25,
              borderRadius: 1,
              fontSize: "0.75rem",
              fontWeight: 500,
              whiteSpace: "nowrap",
              bgcolor: "rgba(15, 76, 92, 0.08)",
              color: "primary.main",
            }}
          >
            {documentTitle(source)}
          </Box>
        </Tooltip>
      );
    }
    if (/^#\d+$/.test(part)) {
      return (
        <Link
          key={index}
          component={RouterLink}
          to={`/tickets/${part.slice(1)}`}
          sx={{ fontWeight: 600, color: inverted ? "inherit" : "primary.main" }}
        >
          {part}
        </Link>
      );
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

interface MessageMarkdownProps {
  text: string;
  /** Light text on the primary-coloured user bubble. */
  inverted?: boolean;
}

/** Small, dependency-free Markdown renderer for assistant replies. */
export function MessageMarkdown({ text, inverted = false }: MessageMarkdownProps) {
  const cited = new Set<string>();
  return (
    <Box
      sx={{
        fontSize: "0.9375rem",
        lineHeight: 1.55,
        "& > * + *": { mt: 1 },
        "& p": { m: 0 },
        "& ul": { m: 0, pl: 2.5 },
        "& li + li": { mt: 0.25 },
      }}
    >
      {parseBlocks(text).map((block, index) => {
        switch (block.kind) {
          case "table":
            return (
              <Box key={index} sx={{ overflowX: "auto" }}>
                <Box
                  component="table"
                  sx={{
                    borderCollapse: "collapse",
                    fontSize: "0.8125rem",
                    "& th, & td": {
                      textAlign: "left",
                      px: 1.25,
                      py: 0.75,
                      borderBottom: 1,
                      borderColor: "divider",
                      verticalAlign: "top",
                    },
                    "& th": { fontWeight: 600, color: "text.secondary" },
                  }}
                >
                  <thead>
                    <tr>
                      {block.header.map((cell, c) => (
                        <th key={c}>{renderInline(cell, inverted, cited)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r}>
                        {row.map((cell, c) => (
                          <td key={c}>{renderInline(cell, inverted, cited)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </Box>
              </Box>
            );
          case "ul":
            return (
              <ul key={index}>
                {block.items.map((item, k) => (
                  <li key={k}>{renderInline(item, inverted, cited)}</li>
                ))}
              </ul>
            );
          case "quote":
            return (
              <Box
                key={index}
                sx={{
                  pl: 1.5,
                  borderLeft: 3,
                  borderColor: "secondary.main",
                  color: "text.secondary",
                }}
              >
                {renderInline(block.text, inverted, cited)}
              </Box>
            );
          default:
            return <p key={index}>{renderInline(block.text, inverted, cited)}</p>;
        }
      })}
    </Box>
  );
}

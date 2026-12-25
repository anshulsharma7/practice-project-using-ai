import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { ChatMessage } from "./ChatMessage";
import { ConfirmCard } from "./ConfirmCard";
import { parseBlocks } from "../../utils/markdownBlocks";

function renderInRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("MessageMarkdown parsing", () => {
  it("turns pipe tables into header and rows, skipping the separator", () => {
    const blocks = parseBlocks(
      "Intro\n| Priority | Target |\n|---|---|\n| P1 | 30 minutes |",
    );
    expect(blocks[1]).toEqual({
      kind: "table",
      header: ["Priority", "Target"],
      rows: [["P1", "30 minutes"]],
    });
  });

  it("groups consecutive bullets into one list", () => {
    expect(parseBlocks("- a\n- b\nafter")).toEqual([
      { kind: "ul", items: ["a", "b"] },
      { kind: "p", text: "after" },
    ]);
  });
});

describe("ChatMessage", () => {
  it("renders bold, citations as document titles and ticket links", () => {
    renderInRouter(
      <ChatMessage
        entry={{
          id: "1",
          role: "assistant",
          content: "P1 is **30 minutes** [02_priority_and_sla.md]. See #1001.",
        }}
      />,
    );
    expect(screen.getByText("30 minutes").tagName).toBe("STRONG");
    expect(screen.getByText("Priority and SLA policy")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "#1001" })).toHaveAttribute(
      "href",
      "/tickets/1001",
    );
  });

  it("explains provenance in plain language and hides details until asked", async () => {
    renderInRouter(
      <ChatMessage
        entry={{
          id: "2",
          role: "assistant",
          content: "Ticket #1004 was not found or you do not have access to it.",
          route: "tickets",
          sources: [{ source: "02_priority_and_sla.md", section: "SLA", score: 0.81 }],
          toolCalls: [
            {
              name: "get_ticket_details",
              arguments: { ticket_id: 1004 },
              ok: false,
              error_code: "TICKET_NOT_FOUND_OR_FORBIDDEN",
            },
          ],
          degraded: true,
        }}
      />,
    );
    expect(screen.getByText("Sources: Priority and SLA policy")).toBeInTheDocument();
    expect(
      screen.getByText("Checked ticket #1004 live: not found or no access"),
    ).toBeInTheDocument();
    // the evidence-rail label names what the reply is based on
    expect(screen.getByText("Blocked by the ticket system")).toBeInTheDocument();

    const toggle = screen.getByRole("button", { name: /how i got this/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/similarity 0\.810/)).toBeInTheDocument();
  });

  it("shows ticket cards for tickets mentioned in the reply", () => {
    renderInRouter(
      <ChatMessage
        entry={{
          id: "3",
          role: "assistant",
          content: "Ticket #1001 is In Progress.",
          tickets: [
            {
              id: 1001,
              title: "Refund not received",
              status: "In Progress",
              priority: "medium",
              updated_at: null,
            },
            {
              id: 7,
              title: "Other",
              status: "Open",
              priority: "low",
              updated_at: null,
            },
          ],
        }}
      />,
    );
    expect(screen.getByRole("link", { name: "Open ticket 1001" })).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Open ticket 7" }),
    ).not.toBeInTheDocument();
  });

  it("labels knowledge answers on the evidence rail", () => {
    renderInRouter(
      <ChatMessage
        entry={{
          id: "5",
          role: "assistant",
          content: "P1 is 30 minutes.",
          route: "knowledge",
          sources: [{ source: "02_priority_and_sla.md", section: "SLA", score: 0.7 }],
        }}
      />,
    );
    expect(screen.getByText("From our help docs")).toBeInTheDocument();
  });

  it("does not show provenance for user messages", () => {
    renderInRouter(<ChatMessage entry={{ id: "4", role: "user", content: "hello" }} />);
    expect(screen.queryByText(/how i got this/i)).not.toBeInTheDocument();
  });
});

describe("ConfirmCard", () => {
  it("calls back on confirm and cancel", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmCard
        action={{ tool: "update_ticket_status", summary: "Close #1003" }}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByText("Change this status?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Yes, go ahead" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe("ChatMessage celebration", () => {
  const changed = {
    id: "9",
    role: "assistant" as const,
    content: "Done - ticket **#1003** changed from Resolved to **Closed**.",
    route: "execute_pending",
    toolCalls: [
      {
        name: "update_ticket_status",
        arguments: { ticket_id: 1003, status: "Closed" },
        ok: true,
        error_code: null,
      },
    ],
  };

  it("bursts confetti for a fresh successful change", () => {
    const { container } = renderInRouter(
      <ChatMessage entry={{ ...changed, fresh: true }} />,
    );
    expect(screen.getByText("Done in the ticket system")).toBeInTheDocument();
    expect(container.querySelectorAll("[style*='--dx']").length).toBe(18);
  });

  it("does not replay confetti for history", () => {
    const { container } = renderInRouter(<ChatMessage entry={changed} />);
    expect(container.querySelectorAll("[style*='--dx']").length).toBe(0);
  });
});

describe("ChatMessage de-duplication", () => {
  it("shows each citation once and each identical check once", () => {
    renderInRouter(
      <ChatMessage
        entry={{
          id: "11",
          role: "assistant",
          content:
            "- P1: 30 minutes [02_priority_and_sla.md]\n- P2: 2 hours [02_priority_and_sla.md]",
          route: "tickets",
          toolCalls: [
            {
              name: "get_ticket_details",
              arguments: { ticket_id: 7 },
              ok: true,
              error_code: null,
            },
            {
              name: "get_ticket_details",
              arguments: { ticket_id: 7 },
              ok: true,
              error_code: null,
            },
          ],
        }}
      />,
    );
    expect(screen.getAllByText("Priority and SLA policy")).toHaveLength(1);
    expect(screen.getAllByText("Checked ticket #7 live")).toHaveLength(1);
  });
});

describe("MessageMarkdown italics", () => {
  it("renders *italic* without stray asterisks", () => {
    renderInRouter(
      <ChatMessage
        entry={{
          id: "12",
          role: "assistant",
          content: 'Latest: *"Finance is reviewing."*',
        }}
      />,
    );
    expect(screen.getByText('"Finance is reviewing."').tagName).toBe("EM");
  });
});

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import {
  AssistantContext,
  type AssistantStore,
} from "../../assistant/assistantContext";
import { AssistantWidget } from "./AssistantWidget";

function makeStore(overrides: Partial<AssistantStore> = {}): AssistantStore {
  return {
    widgetOpen: false,
    setWidgetOpen: vi.fn(),
    askFlo: vi.fn(),
    users: [{ id: 4, name: "Dave Customer", email: "d@x", role: "requester" }],
    user: { id: 4, name: "Dave Customer", email: "d@x", role: "requester" },
    userId: 4,
    setUserId: vi.fn(),
    sessionId: null,
    sessionTitle: null,
    entries: [],
    pending: null,
    sessions: [],
    myTickets: [],
    loadingTickets: false,
    health: undefined,
    documents: [],
    isSending: false,
    error: null,
    send: vi.fn(),
    retry: vi.fn(),
    newConversation: vi.fn(),
    openSession: vi.fn(),
    askAbout: vi.fn(),
    ...overrides,
  };
}

/** Holds widget open state like the real provider so open/close works in tests. */
function Harness({ store }: { store: AssistantStore }) {
  const [widgetOpen, setWidgetOpen] = useState(store.widgetOpen);
  return (
    <AssistantContext.Provider value={{ ...store, widgetOpen, setWidgetOpen }}>
      <AssistantWidget />
    </AssistantContext.Provider>
  );
}

function renderWidget(store: AssistantStore, path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Harness store={store} />
    </MemoryRouter>,
  );
}

describe("AssistantWidget", () => {
  it("opens from the launcher and greets the user", async () => {
    renderWidget(makeStore());
    expect(
      screen.queryByRole("dialog", { name: "Chat with Flo" }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Chat with Flo" }));
    expect(screen.getByRole("dialog", { name: "Chat with Flo" })).toBeInTheDocument();
    expect(screen.getAllByText(/Hi Dave!/).length).toBeGreaterThan(0);
  });

  it("sends a quick reply", async () => {
    const store = makeStore();
    renderWidget(store);
    await userEvent.click(screen.getByRole("button", { name: "Chat with Flo" }));
    await userEvent.click(
      screen.getByRole("button", { name: "What's your SLA policy?" }),
    );
    expect(store.send).toHaveBeenCalledWith("What's your SLA policy?");
  });

  it("expands, shrinks and closes with Escape", async () => {
    renderWidget(makeStore());
    await userEvent.click(screen.getByRole("button", { name: "Chat with Flo" }));
    await userEvent.click(screen.getByRole("button", { name: "Expand" }));
    expect(screen.getByRole("button", { name: "Make smaller" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Chat with Flo" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("is hidden on the full assistant page", () => {
    renderWidget(makeStore(), "/assistant");
    expect(
      screen.queryByRole("button", { name: "Chat with Flo" }),
    ).not.toBeInTheDocument();
  });

  it("shows the conversation when there are messages", async () => {
    renderWidget(
      makeStore({
        entries: [
          { id: "1", role: "user", content: "hello" },
          {
            id: "2",
            role: "assistant",
            content: "Hi! How can I help?",
            route: "greeting",
          },
        ],
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Chat with Flo" }));
    expect(screen.getByText("Hi! How can I help?")).toBeInTheDocument();
  });
});

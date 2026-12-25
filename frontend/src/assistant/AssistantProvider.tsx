import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState, type ReactNode } from "react";

import {
  getAssistantHealth,
  getAssistantSession,
  listAssistantSessions,
  listMyTickets,
  sendChatMessage,
} from "../api/assistant";
import { DEFAULT_USER_ID } from "../api/client";
import type { ChatEntry } from "../components/assistant/ChatMessage";
import { useUsers } from "../hooks/useUsers";
import type { AssistantPendingAction, AssistantTicketCard } from "../types";
import { documentTitle } from "../utils/assistantLabels";
import { AssistantContext, type AssistantStore } from "./assistantContext";

const MUTATING = new Set([
  "create_ticket",
  "add_ticket_comment",
  "update_ticket_status",
]);

/** Holds the live conversation at app level so it survives navigation. */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { data: users = [] } = useUsers();
  const [userId, setUserIdState] = useState<number>(DEFAULT_USER_ID);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionTitle, setSessionTitle] = useState<string | null>(null);
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [pending, setPending] = useState<AssistantPendingAction | null>(null);
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const [widgetOpen, setWidgetOpen] = useState(false);

  const health = useQuery({
    queryKey: ["assistant", "health"],
    queryFn: getAssistantHealth,
    refetchInterval: 30_000,
  });
  const sessions = useQuery({
    queryKey: ["assistant", "sessions", userId],
    queryFn: () => listAssistantSessions(userId),
  });
  const myTickets = useQuery({
    queryKey: ["assistant", "my-tickets", userId],
    queryFn: () => listMyTickets(userId),
  });

  const chat = useMutation({
    mutationFn: (message: string) => sendChatMessage(userId, message, sessionId),
    onSuccess: (response) => {
      setSessionId(response.session_id);
      setPending(response.pending_action);
      setEntries((previous) => [
        ...previous,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: response.reply,
          route: response.route,
          sources: response.sources,
          toolCalls: response.tool_calls,
          tickets: response.tickets,
          degraded: response.degraded,
          fresh: true,
        },
      ]);
      void queryClient.invalidateQueries({
        queryKey: ["assistant", "sessions", userId],
      });
      void queryClient.invalidateQueries({ queryKey: ["assistant", "health"] });
      if (response.tool_calls.some((call) => call.ok && MUTATING.has(call.name))) {
        void queryClient.invalidateQueries({
          queryKey: ["assistant", "my-tickets", userId],
        });
        void queryClient.invalidateQueries({ queryKey: ["tickets"] });
      }
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ["assistant", "health"] });
    },
  });

  const send = useCallback(
    (message: string) => {
      const text = message.trim();
      if (!text || chat.isPending) return;
      if (!sessionId && entries.length === 0) setSessionTitle(text);
      setEntries((previous) => [
        ...previous,
        { id: `u-${Date.now()}`, role: "user", content: text, fresh: true },
      ]);
      setLastMessage(text);
      setPending(null);
      chat.mutate(text);
    },
    [chat, sessionId, entries.length],
  );

  const newConversation = useCallback(() => {
    setSessionId(null);
    setSessionTitle(null);
    setEntries([]);
    setPending(null);
    chat.reset();
  }, [chat]);

  const retry = useCallback(() => {
    if (!lastMessage) return;
    setEntries((previous) => previous.slice(0, -1)); // drop the unanswered message
    chat.reset();
    send(lastMessage);
  }, [chat, lastMessage, send]);

  const openSession = useCallback(
    async (id: string) => {
      const detail = await getAssistantSession(userId, id);
      chat.reset();
      setSessionId(id);
      setSessionTitle(detail.title);
      setPending(detail.pending_action);
      setEntries(
        detail.messages.map((message) => ({
          id: String(message.id),
          role: message.role,
          content: message.content,
          route: message.role === "assistant" ? message.route : null,
          sources: message.details?.sources,
          toolCalls: message.details?.tool_calls,
          tickets: message.details?.tickets,
          degraded: message.details?.degraded,
        })),
      );
    },
    [chat, userId],
  );

  const setUserId = useCallback(
    (id: number) => {
      setUserIdState(id);
      newConversation();
    },
    [newConversation],
  );

  const askAbout = useCallback(
    (ticket: AssistantTicketCard) => send(`What's the latest on ticket #${ticket.id}?`),
    [send],
  );

  const askFlo = useCallback(
    (question: string) => {
      setWidgetOpen(true);
      send(question);
    },
    [send],
  );

  const documents = useMemo(
    () => [
      ...new Set(
        entries.flatMap((e) => (e.sources ?? []).map((s) => documentTitle(s.source))),
      ),
    ],
    [entries],
  );

  const store: AssistantStore = {
    users,
    user: users.find((u) => u.id === userId),
    userId,
    setUserId,
    sessionId,
    sessionTitle,
    entries,
    pending,
    sessions: sessions.data ?? [],
    myTickets: myTickets.data,
    loadingTickets: myTickets.isLoading,
    health: health.data,
    documents,
    isSending: chat.isPending,
    error: chat.isError ? chat.error : null,
    send,
    retry,
    newConversation,
    openSession,
    askAbout,
    widgetOpen,
    setWidgetOpen,
    askFlo,
  };

  return (
    <AssistantContext.Provider value={store}>{children}</AssistantContext.Provider>
  );
}

import { createContext, useContext } from "react";

import type { ChatEntry } from "../components/assistant/ChatMessage";
import type {
  AssistantHealth,
  AssistantPendingAction,
  AssistantSession,
  AssistantTicketCard,
  User,
} from "../types";

/** One conversation shared by the floating widget and the full assistant page. */
export interface AssistantStore {
  users: User[];
  user: User | undefined;
  userId: number;
  setUserId: (id: number) => void;

  sessionId: string | null;
  sessionTitle: string | null;
  entries: ChatEntry[];
  pending: AssistantPendingAction | null;
  sessions: AssistantSession[];
  myTickets: AssistantTicketCard[] | undefined;
  loadingTickets: boolean;
  health: AssistantHealth | undefined;
  documents: string[];

  isSending: boolean;
  error: unknown;
  send: (message: string) => void;
  retry: () => void;
  newConversation: () => void;
  openSession: (id: string) => Promise<void>;
  askAbout: (ticket: AssistantTicketCard) => void;

  /** Floating chat widget visibility (shared so other pages can open it). */
  widgetOpen: boolean;
  setWidgetOpen: (open: boolean) => void;
  /** Open the floating chat and ask Flo a question. */
  askFlo: (question: string) => void;
}

export const AssistantContext = createContext<AssistantStore | null>(null);

export function useAssistant(): AssistantStore {
  const store = useContext(AssistantContext);
  if (!store) throw new Error("useAssistant must be used inside <AssistantProvider>");
  return store;
}

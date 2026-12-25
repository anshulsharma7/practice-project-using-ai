import { apiClient } from "./client";
import type {
  AssistantChatResponse,
  AssistantHealth,
  AssistantSession,
  AssistantSessionDetail,
  AssistantTicketCard,
} from "../types";

/** The assistant acts as the selected demo user (sent as X-User-Id). */
function asUser(userId: number) {
  return { headers: { "X-User-Id": String(userId) } };
}

export async function sendChatMessage(
  userId: number,
  message: string,
  sessionId: string | null,
): Promise<AssistantChatResponse> {
  const response = await apiClient.post<AssistantChatResponse>(
    "/assistant/chat",
    { message, session_id: sessionId },
    { ...asUser(userId), timeout: 120_000 },
  );
  return response.data;
}

export async function listAssistantSessions(
  userId: number,
): Promise<AssistantSession[]> {
  const response = await apiClient.get<AssistantSession[]>(
    "/assistant/sessions",
    asUser(userId),
  );
  return response.data;
}

export async function getAssistantSession(
  userId: number,
  sessionId: string,
): Promise<AssistantSessionDetail> {
  const response = await apiClient.get<AssistantSessionDetail>(
    `/assistant/sessions/${sessionId}`,
    asUser(userId),
  );
  return response.data;
}

export async function getAssistantHealth(): Promise<AssistantHealth> {
  const response = await apiClient.get<AssistantHealth>("/assistant/health");
  return response.data;
}

export async function listMyTickets(userId: number): Promise<AssistantTicketCard[]> {
  const response = await apiClient.get<AssistantTicketCard[]>(
    "/assistant/my-tickets",
    asUser(userId),
  );
  return response.data;
}

import type { AssistantSource, AssistantToolCall } from "../types";

/** What an assistant reply is based on; drives the evidence-rail marker. */
export type EvidenceKind =
  | "knowledge"
  | "live"
  | "changed"
  | "confirm"
  | "denied"
  | "refused"
  | "limited"
  | "abstain"
  | "plain";

interface EvidenceInput {
  route?: string | null;
  sources?: AssistantSource[];
  toolCalls?: AssistantToolCall[];
  degraded?: boolean;
  pending?: boolean;
  content: string;
}

const MUTATING_TOOLS = new Set([
  "create_ticket",
  "add_ticket_comment",
  "update_ticket_status",
]);

export function evidenceKind(entry: EvidenceInput): EvidenceKind {
  const calls = entry.toolCalls ?? [];
  if (entry.pending) return "confirm";
  if (entry.route === "refuse") return "refused";
  if (calls.some((c) => !c.ok)) return "denied";
  if (calls.some((c) => c.ok && MUTATING_TOOLS.has(c.name))) return "changed";
  if (calls.length > 0) return "live";
  if (entry.sources?.length) return entry.degraded ? "limited" : "knowledge";
  if (entry.route === "knowledge" && /couldn't find/i.test(entry.content))
    return "abstain";
  if (entry.degraded) return "limited";
  return "plain";
}

export const EVIDENCE_LABEL: Record<EvidenceKind, string> = {
  knowledge: "From our help docs",
  live: "Live ticket check",
  changed: "Done in the ticket system",
  confirm: "Needs your OK",
  denied: "Blocked by the ticket system",
  refused: "Refused for safety",
  limited: "Limited mode",
  abstain: "Not in our docs",
  plain: "Flo",
};

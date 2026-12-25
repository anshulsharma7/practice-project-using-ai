import type { AssistantToolCall } from "../types";

/** Human titles for knowledge-base files (fallback: prettified file name). */
const DOCUMENT_TITLES: Record<string, string> = {
  "01_ticket_lifecycle.md": "Ticket lifecycle",
  "02_priority_and_sla.md": "Priority and SLA policy",
  "03_roles_and_access.md": "Roles and access",
  "04_comments_and_handover.md": "Comments and handover",
  "05_ticket_creation_and_triage.md": "Ticket creation and triage",
  "06_troubleshooting.md": "Troubleshooting guide",
  "07_faq.md": "Support FAQ",
  "08_assistant_boundaries.md": "Assistant boundaries",
  "09_fictional_products.md": "Product plans",
};

export function documentTitle(source: string): string {
  if (DOCUMENT_TITLES[source]) return DOCUMENT_TITLES[source];
  const base = source.replace(/\.md$/, "").replace(/^\d+_/, "").replaceAll("_", " ");
  return base.charAt(0).toUpperCase() + base.slice(1);
}

const ERROR_LABELS: Record<string, string> = {
  TICKET_NOT_FOUND_OR_FORBIDDEN: "not found or no access",
  TRANSITION_NOT_ALLOWED: "status change not allowed",
  UNAUTHENTICATED: "identity rejected",
  VALIDATION_ERROR: "invalid details",
  FORBIDDEN: "not permitted",
};

export function errorLabel(code: string | null): string {
  if (!code) return "failed";
  return ERROR_LABELS[code] ?? code.toLowerCase().replaceAll("_", " ");
}

/** One short, user-facing sentence describing a tool call. */
export function describeToolCall(call: AssistantToolCall): string {
  const ticket =
    typeof call.arguments.ticket_id === "number" ? call.arguments.ticket_id : null;
  const query = typeof call.arguments.query === "string" ? call.arguments.query : "";
  switch (call.name) {
    case "get_ticket_details":
      return `Checked ticket #${ticket ?? "?"} live`;
    case "search_tickets":
      return query
        ? `Searched your tickets for "${query}"`
        : "Listed your recent tickets";
    case "create_ticket":
      return "Created a ticket";
    case "add_ticket_comment":
      return `Added a comment to #${ticket ?? "?"}`;
    case "update_ticket_status":
      return `Changed the status of #${ticket ?? "?"}`;
    default:
      return call.name.replaceAll("_", " ");
  }
}

export const ROUTE_LABELS: Record<string, string> = {
  knowledge: "Knowledge base answer",
  tickets: "Ticket tools",
  execute_pending: "Confirmed action",
  cancel_pending: "Cancelled action",
  refuse: "Refused by safety rules",
  clarify: "Clarifying question",
  greeting: "Greeting",
  out_of_scope: "Out of scope",
};

export const ROLE_DESCRIPTIONS: Record<string, string> = {
  requester: "Customer: sees only their own tickets",
  agent: "Support agent: own and assigned tickets",
  admin: "Administrator: sees every ticket",
};

export const PENDING_ACTION_LABELS: Record<string, string> = {
  create_ticket: "Create this ticket?",
  add_ticket_comment: "Add this comment?",
  update_ticket_status: "Change this status?",
};

export function relativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const minutes = Math.round((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return then.toLocaleDateString();
}

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";

import { useAssistant } from "../../assistant/assistantContext";
import { getErrorMessage } from "../../api/errors";
import { ChatMessage, TypingBubble } from "./ChatMessage";
import { ConfirmCard } from "./ConfirmCard";
import { RAIL_WIDTH } from "./tokens";

/** Messages of the current conversation, shared by the page and the widget. */
export function ChatTranscript() {
  const { entries, pending, isSending, error, send, retry } = useAssistant();
  const lastAssistantIndex = entries.map((e) => e.role).lastIndexOf("assistant");

  return (
    // The transcript's width drives @container rules (e.g. compact ticket cards).
    <Box sx={{ containerType: "inline-size" }}>
      {entries.map((entry, index) => (
        <ChatMessage
          key={entry.id}
          entry={entry}
          footer={
            pending && index === lastAssistantIndex ? (
              <ConfirmCard
                action={pending}
                disabled={isSending}
                onConfirm={() => send("yes")}
                onCancel={() => send("no")}
              />
            ) : null
          }
        />
      ))}
      {isSending ? <TypingBubble /> : null}
      {error ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={retry}>
              Try again
            </Button>
          }
          sx={{ mb: 3, ml: `${RAIL_WIDTH + 10}px` }}
        >
          Your message didn't reach Flo. {getErrorMessage(error)}
        </Alert>
      ) : null}
    </Box>
  );
}

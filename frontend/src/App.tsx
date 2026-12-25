import { AssistantProvider } from "./assistant/AssistantProvider";
import { AppRouter } from "./router";

export function App() {
  return (
    <AssistantProvider>
      <AppRouter />
    </AssistantProvider>
  );
}

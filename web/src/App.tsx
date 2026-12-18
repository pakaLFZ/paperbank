import { LibraryPage } from "./library/LibraryPage";
import { NotesPage } from "./notes/NotesPage";
import { useRoute } from "./nav";
import { ReaderPage } from "./reader/ReaderPage";
import { SettingsPage } from "./settings/SettingsPage";
import { TopicsPage } from "./topics/TopicsPage";
import { BankGate } from "./ui/BankGate";
import { Invitations } from "./ui/Invitations";
import { Navigator } from "./ui/Navigator";
import { Toaster } from "./ui/toast";
import { Tips } from "./ui/Tip";
import { WindowControls } from "./ui/WindowControls";

export function App() {
  const route = useRoute();
  return (
    <Tips>
      <BankGate>
        {route.page === "read" ? (
          <ReaderPage key={route.paper} route={route} />
        ) : route.page === "settings" ? (
          <SettingsPage />
        ) : route.page === "topics" ? (
          <TopicsPage route={route} />
        ) : route.page === "notes" ? (
          <NotesPage initial={route.q} />
        ) : (
          <LibraryPage initial={route.q} />
        )}
        <Invitations />
        <Navigator />
      </BankGate>
      <WindowControls height={route.page === "read" ? 40 : 56} />
      <Toaster />
    </Tips>
  );
}

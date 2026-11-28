import { LibraryPage } from "./library/LibraryPage";
import { NotesPage } from "./notes/NotesPage";
import { useRoute } from "./nav";
import { ReaderPage } from "./reader/ReaderPage";
import { Tips } from "./ui/Tip";

export function App() {
  const route = useRoute();
  return (
    <Tips>
      {route.page === "read" ? (
        <ReaderPage key={route.paper} route={route} />
      ) : route.page === "notes" ? (
        <NotesPage initial={route.q} />
      ) : (
        <LibraryPage initial={route.q} />
      )}
    </Tips>
  );
}

import "./styles.css";
import { refreshBanks } from "./ui/bootBanks";

/* The device list is asked for first (ui/bootBanks.ts); the app's modules, which read it as they load, come after. */
async function boot(): Promise<void> {
  await refreshBanks();
  const [{ createRoot }, { App }, { followAppTextSize }, { holdWindowZoom }, { followInputMode }] = await Promise.all([
    import("react-dom/client"),
    import("./App"),
    import("./ui/appTextSize"),
    import("./ui/desktop"),
    import("./ui/inputMode"),
  ]);
  followInputMode();
  holdWindowZoom();
  followAppTextSize();
  createRoot(document.getElementById("root")!).render(<App />);
}

void boot();

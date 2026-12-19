import "./polyfills";
import { Component, type ReactNode } from "react";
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
  const root = document.getElementById("root")!;
  root.replaceChildren();
  createRoot(root).render(
    <StartGuard>
      <App />
    </StartGuard>,
  );
  (window as unknown as { paperbankStarted: boolean }).paperbankStarted = true;
}

/* A render that throws shows what failed (index.html's reporter) instead of leaving the window blank. */
class StartGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  componentDidCatch(error: unknown): void {
    (window as unknown as { paperbankStarted: boolean }).paperbankStarted = false;
    (window as unknown as { paperbankFailed?: (error: unknown) => void }).paperbankFailed?.(error);
  }
  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

boot().catch((error: unknown) => (window as unknown as { paperbankFailed?: (error: unknown) => void }).paperbankFailed?.(error));

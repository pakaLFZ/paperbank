import { useEffect, useState, type ReactNode } from "react";
import { DESKTOP } from "../api";
import { BANK, bankStates, deviceName, serverAnswers, type BankState } from "./banks";
import { ConnectionNotice } from "./ConnectionNotice";
import { ChangeDevice, NotConnected } from "./NotConnected";
import { Spinner } from "./Spinner";

/**
 * In the desktop app the window opens before its bank answers (an ssh login, a local server starting). Until the chosen bank's server answers, this shows what is happening there, a question the connection waits on, or the failure with the ways on (NotConnected). Once it has answered the page stays, whatever the connection does; ConnectionNotice says how it stands. In a browser it shows the page at once.
 */
export function BankGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!DESKTOP);
  const [asIs, setAsIs] = useState(false);
  const [state, setState] = useState<BankState | null>(null);
  const [failure, setFailure] = useState<BankState | null>(null);

  useEffect(() => {
    if (ready) return;
    let timer: number | undefined;
    let gone = false;
    const tick = async () => {
      const states = await bankStates().catch(() => [] as BankState[]);
      const here = states.find((each) => each.key === BANK?.key) ?? null;
      const open = !here || (here.state === "ready" && (asIs || !here.old));
      const answered = open && (await serverAnswers());
      if (gone) return;
      if (answered) return setReady(true);
      setState(here);
      setFailure((was) => (here?.state === "failed" ? here : here?.state === "connecting" ? was : null));
      timer = window.setTimeout(tick, 700);
    };
    void tick();
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [ready, asIs]);

  if (ready) return <>{children}{DESKTOP ? <ConnectionNotice /> : null}</>;
  const name = BANK ? deviceName(BANK) : "the library";
  const asked = state?.state === "ready" && state.old && !asIs ? state : null;
  const shown = asked ?? failure;
  return (
    <div data-tauri-drag-region className="flex h-full justify-center overflow-y-auto p-6 pt-12">
      <div className="my-auto w-[min(520px,100%)]">
        {shown ? (
          <NotConnected key={shown.why} state={shown} trying={state?.state === "connecting"} onAsIs={() => setAsIs(true)} />
        ) : (
          <div className="flex flex-col items-center gap-3">
            <Spinner label={state?.state === "installing" ? `Setting up paperbank on ${name}: ${state.step ?? ""}` : state?.state === "updating" ? `Updating paperbank on ${name}` : `Connecting to ${name}`} />
            <ChangeDevice />
          </div>
        )}
      </div>
    </div>
  );
}

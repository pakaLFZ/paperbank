import { useEffect, useState, type ReactNode } from "react";
import { DESKTOP } from "../api";
import { BANK, bankStates, deviceName, serverAnswers, type BankState } from "./banks";
import { ConnectionNotice } from "./ConnectionNotice";
import { ChangeDevice, NotConnected, underWay } from "./NotConnected";
import { Spinner } from "./Spinner";

/**
 * In the desktop app the window opens before its bank answers (an ssh login, a local server starting). Until the chosen bank's server answers, this shows what is happening there, or the failure with the ways on (NotConnected). Once it has answered the page stays, whatever the connection does; ConnectionNotice says how it stands. In a browser it shows the page at once.
 */
export function BankGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!DESKTOP);
  const [state, setState] = useState<BankState | null>(null);
  const [failure, setFailure] = useState<BankState | null>(null);

  useEffect(() => {
    if (ready) return;
    let timer: number | undefined;
    let gone = false;
    const tick = async () => {
      const states = await bankStates().catch(() => [] as BankState[]);
      const here = states.find((each) => each.key === BANK?.key) ?? null;
      const open = !here || here.state === "ready";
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
  }, [ready]);

  if (ready) return <>{children}{DESKTOP ? <ConnectionNotice /> : null}</>;
  const name = BANK ? deviceName(BANK) : "the library";
  const shown = failure;
  return (
    <div data-tauri-drag-region className="flex h-full justify-center overflow-y-auto p-6 pt-12">
      <div className="my-auto w-[min(520px,100%)]">
        {shown ? (
          <NotConnected key={shown.why} state={shown} trying={state?.state === "connecting"} />
        ) : (
          <div className="flex flex-col items-center gap-3">
            <Spinner label={underWay(state, name)} />
            <ChangeDevice />
          </div>
        )}
      </div>
    </div>
  );
}

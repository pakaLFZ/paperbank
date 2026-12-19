import { useEffect, useState, type ReactNode } from "react";
import { DESKTOP, server } from "../api";
import { BANK, OTHERS, bankStates, deviceName, switchBank, type BankState } from "./banks";
import { SetupGuide } from "./SetupGuide";
import { Spinner } from "./Spinner";

async function pingHere(): Promise<boolean> {
  try {
    return (await fetch(server("/api/ping"))).ok;
  } catch {
    return false;
  }
}

/**
 * In the desktop app the window opens before its bank answers (an ssh login, a local server starting). Until the
 * chosen bank's server answers, this shows what is happening there, and on a failure the reason with a guide that fixes
 * every setting it can come from (SetupGuide), and the way to the other devices. In a browser it shows the page at once.
 */
export function BankGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!DESKTOP);
  const [state, setState] = useState<BankState | null>(null);

  useEffect(() => {
    if (!DESKTOP) return;
    let timer: number | undefined;
    let gone = false;
    const tick = async () => {
      if (await pingHere()) return setReady(true);
      const states = await bankStates().catch(() => [] as BankState[]);
      if (gone) return;
      setState(states.find((each) => each.key === BANK?.key) ?? null);
      timer = window.setTimeout(tick, 700);
    };
    void tick();
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, []);

  if (ready) return <>{children}</>;
  const name = BANK ? deviceName(BANK) : "the library";
  return (
    <div data-tauri-drag-region className="flex h-full justify-center overflow-y-auto p-6 pt-12">
      <div className="my-auto flex w-[min(600px,100%)] flex-col gap-3 text-[14px]">
        {state?.state === "failed" ? (
          <>
            <p className="font-medium text-[var(--color-ink)]">{name} is not connected</p>
            <SetupGuide
              key={state.error}
              bank={state.key}
              error={state.error ?? ""}
              other={OTHERS.slice(0, 3).map((other) => (
                <button key={other.key} type="button" onClick={() => switchBank(other.key)} className="h-8 rounded-[var(--radius-control)] px-3 text-[13px] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]">
                  Open {deviceName(other)} instead
                </button>
              ))}
            />
          </>
        ) : (
          <Spinner label={state?.state === "installing" ? `Setting up paperbank on ${name} the first time (about a minute): ${state.step ?? ""}` : state?.state === "updating" ? `Updating paperbank on ${name}` : `Connecting to ${name}`} />
        )}
      </div>
    </div>
  );
}

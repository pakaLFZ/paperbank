import { useEffect, useState, type ReactNode } from "react";
import { DESKTOP, server } from "../api";
import { BANK, OTHER, bankStates, deviceName, retryBank, switchBank, type BankState } from "./banks";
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
 * chosen bank's server answers, this shows what is happening there, and on a failure the reason with Retry and the
 * way to the other bank. In a browser it shows the page at once.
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
    <div data-tauri-drag-region className="flex h-full items-center justify-center p-6">
      <div className="flex w-[min(460px,100%)] flex-col gap-3 text-[14px]">
        {state?.state === "failed" ? (
          <>
            <p className="font-medium text-[var(--color-ink)]">{name} is not connected</p>
            <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[var(--color-ink-muted)]">{state.error}</p>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => BANK && void retryBank(BANK.key)} className="h-8 rounded-[var(--radius-control)] bg-[var(--color-ink)] px-3 text-[13px] font-medium text-[var(--color-on-ink)] hover:opacity-90">
                Retry
              </button>
              {OTHER ? (
                <button type="button" onClick={() => OTHER && switchBank(OTHER.key)} className="h-8 rounded-[var(--radius-control)] px-3 text-[13px] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]">
                  Open {deviceName(OTHER)} instead
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <Spinner label={`Connecting to ${name}`} />
        )}
      </div>
    </div>
  );
}

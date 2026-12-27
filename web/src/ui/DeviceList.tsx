import clsx from "clsx";
import { Check, Cloud, Laptop } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { addAndOpen, BANK, BANKS, bankStates, deviceName, kindOf, newDevice, retryBank, sshHostsFound, switchBank, type Bank, type BankState } from "./banks";
import { MENU_ROW } from "./controls";
import { toast } from "./toast";

export const DOT = { idle: "bg-[var(--color-ink-faint)]", ready: "bg-[#3f8a7e]", connecting: "bg-[var(--color-ink-faint)]", updating: "bg-[var(--color-ink-faint)]", installing: "bg-[var(--color-ink-faint)]", failed: "bg-[var(--color-danger)]" } as const;
export const WORDS = { idle: "not connected", ready: "connected", connecting: "connecting", updating: "updating paperbank", installing: "setting up paperbank", failed: "not connected" } as const;

export function DeviceIcon({ bank }: { bank: Bank }) {
  return kindOf(bank) === "local" ? <Laptop size={15} strokeWidth={1.6} /> : <Cloud size={15} strokeWidth={1.6} />;
}

/** How every device stands, asked of the shell again and again while the caller is on screen, and at once by `read`. */
export function useBankStates(): { states: BankState[]; read: () => void } {
  const [states, setStates] = useState<BankState[]>([]);
  const ask = useRef<() => void>(() => undefined);
  useEffect(() => {
    let timer: number | undefined;
    ask.current = () => {
      window.clearTimeout(timer);
      void bankStates()
        .then((found) => {
          setStates(found);
          return found.some((each) => each.state === "connecting" || each.state === "updating" || each.state === "installing");
        }, () => false)
        .then((busy) => {
          window.clearTimeout(timer);
          timer = window.setTimeout(ask.current, busy ? 700 : 3000);
        });
    };
    ask.current();
    return () => {
      ask.current = () => undefined;
      window.clearTimeout(timer);
    };
  }, []);
  return { states, read: useCallback(() => ask.current(), []) };
}

/** The hosts of the ssh settings that are no device yet, read again each time the list is shown; a click adds one, opens it and connects. */
export function FoundHosts({ className }: { className?: string }) {
  const [found, setFound] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    sshHostsFound().then(setFound, () => undefined);
  }, []);
  if (!found.length) return null;
  const add = (alias: string) => {
    setAdding(true);
    addAndOpen(newDevice("ssh", alias)).catch((reason) => {
      setAdding(false);
      toast(String(reason), "danger");
    });
  };
  return (
    <div className={className}>
      <p className="px-2.5 pb-1 pt-2 text-[12px] text-[var(--color-ink-faint)]">Found in your ssh settings</p>
      {found.map((alias) => (
        <button key={alias} type="button" disabled={adding} onClick={() => add(alias)} className={MENU_ROW}>
          <Cloud size={15} strokeWidth={1.6} />
          <span className="min-w-0 flex-1 truncate">{alias}</span>
          <span className="text-[12px] text-[var(--color-ink-faint)]">Connect</span>
        </button>
      ))}
    </div>
  );
}

/** Every device with how it stands, a Reconnect button on one that is not connected, this computer always among them, then the hosts of the ssh settings. Choosing a device reloads the window on it. */
export function DeviceList() {
  const { states, read } = useBankStates();
  const reconnect = (key: string) => void retryBank(key).then(read, read);
  return (
    <div className="flex max-h-[min(420px,60vh)] flex-col overflow-y-auto">
      {BANKS.map((bank) => {
        const state = states.find((each) => each.key === bank.key)?.state ?? "idle";
        const chosen = bank.key === BANK?.key;
        return (
          <div key={bank.key} className="flex shrink-0 items-center gap-1">
            <button type="button" className={clsx(MENU_ROW, "h-auto min-w-0 flex-1 py-2")} onClick={() => (chosen ? undefined : switchBank(bank.key))}>
              <DeviceIcon bank={bank} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{deviceName(bank)}</span>
                <span className="flex items-center gap-1.5 truncate text-[12px] text-[var(--color-ink-faint)]">
                  <span aria-hidden className={clsx("block size-1.5 shrink-0 rounded-full", DOT[state])} />
                  {WORDS[state]}{bank.place ? ` · ${bank.place}` : ""}
                </span>
              </span>
              {chosen ? <Check size={15} strokeWidth={1.7} /> : null}
            </button>
            {state === "failed" ? (
              <button type="button" onClick={() => reconnect(bank.key)} className="mr-1 h-7 shrink-0 rounded-[var(--radius-control)] px-2.5 text-[12px] font-medium text-[var(--color-ink)] shadow-[inset_0_0_0_1px_var(--color-line)] hover:bg-[var(--color-hover)]">
                Reconnect
              </button>
            ) : null}
          </div>
        );
      })}
      {BANKS.some((bank) => kindOf(bank) === "local") ? null : (
        <button type="button" onClick={() => void addAndOpen(newDevice("local")).catch((reason) => toast(String(reason), "danger"))} className={MENU_ROW}>
          <Laptop size={15} strokeWidth={1.6} />
          This device
        </button>
      )}
      <FoundHosts />
    </div>
  );
}

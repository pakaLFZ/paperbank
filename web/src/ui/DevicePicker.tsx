import clsx from "clsx";
import { Check, ChevronDown, Cloud, Laptop } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { BANK, BANKS, bankStates, cameBack, deviceName, kindOf, retryBank, switchBank, type Bank, type BankState } from "./banks";
import { MENU_ROW } from "./controls";

const DOT = { ready: "bg-[#3f8a7e]", connecting: "bg-[var(--color-ink-faint)]", updating: "bg-[var(--color-ink-faint)]", installing: "bg-[var(--color-ink-faint)]", failed: "bg-[var(--color-danger)]" } as const;
const WORDS = { ready: "connected", connecting: "connecting", updating: "updating paperbank", installing: "setting up paperbank", failed: "not connected" } as const;

export function DeviceIcon({ bank }: { bank: Bank }) {
  return kindOf(bank) === "local" ? <Laptop size={15} strokeWidth={1.6} /> : <Cloud size={15} strokeWidth={1.6} />;
}

/**
 * The desktop app's library chooser, in the top row: the device whose library the window shows ("This device", or
 * "Cloud (fornax)" after the ssh host, or the name given it), and a menu of every device with how each stands. Choosing
 * another reloads on its server.
 * A device that is not connected carries a Reconnect button; while one is connecting its state is asked for more often.
 */
export function DevicePicker() {
  const [states, setStates] = useState<BankState[]>([]);
  const read = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (BANKS.length < 2) return;
    let timer: number | undefined;
    let down = false;
    read.current = () => {
      window.clearTimeout(timer);
      void bankStates()
        .then((found) => {
          const here = found.find((each) => each.key === BANK?.key)?.state;
          if (down && here === "ready") cameBack();
          if (here) down = here !== "ready";
          setStates(found);
          return found.some((each) => each.state === "connecting" || each.state === "updating" || each.state === "installing");
        }, () => false)
        .then((connecting) => (timer = window.setTimeout(read.current, connecting ? 700 : 5000)));
    };
    read.current();
    return () => {
      read.current = () => undefined;
      window.clearTimeout(timer);
    };
  }, []);
  const reconnect = (key: string) => void retryBank(key).then(read.current, read.current);
  const here = BANK;
  if (BANKS.length < 2 || !here) return null;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Library on ${deviceName(here)}`}
          className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 text-[13px] text-[var(--color-ink-muted)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]"
        >
          <DeviceIcon bank={here} />
          <span className="hidden max-w-[180px] truncate sm:inline">{deviceName(here)}</span>
          <ChevronDown size={13} strokeWidth={1.7} className="text-[var(--color-ink-faint)]" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="glass z-50 flex min-w-[260px] flex-col rounded-[var(--radius-menu)] p-1">
          {BANKS.map((bank) => {
            const state = states.find((each) => each.key === bank.key)?.state ?? "connecting";
            const chosen = bank.key === here.key;
            return (
              <div key={bank.key} className="flex items-center gap-1">
              <Popover.Close asChild>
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
              </Popover.Close>
              {state === "failed" ? (
                <button type="button" onClick={() => reconnect(bank.key)} className="mr-1 h-7 shrink-0 rounded-[var(--radius-control)] px-2.5 text-[12px] font-medium text-[var(--color-ink)] shadow-[inset_0_0_0_1px_var(--color-line)] hover:bg-[var(--color-hover)]">
                  Reconnect
                </button>
              ) : null}
              </div>
            );
          })}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

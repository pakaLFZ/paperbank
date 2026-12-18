import clsx from "clsx";
import { Check, ChevronDown, Cloud, Laptop } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useState } from "react";
import { BANK, BANKS, bankStates, deviceName, switchBank, type Bank, type BankState } from "./banks";
import { MENU_ROW } from "./controls";

const DOT = { ready: "bg-[#3f8a7e]", connecting: "bg-[var(--color-ink-faint)]", failed: "bg-[var(--color-danger)]" } as const;
const WORDS = { ready: "connected", connecting: "connecting", failed: "not connected" } as const;

function DeviceIcon({ bank }: { bank: Bank }) {
  return bank.key === "local" ? <Laptop size={15} strokeWidth={1.6} /> : <Cloud size={15} strokeWidth={1.6} />;
}

/**
 * The desktop app's library chooser, in the top row: the device whose library the window shows ("This device", or
 * "Cloud (fornax)" after the ssh host), and a menu of both with how each stands. Choosing the other reloads on its server.
 */
export function DevicePicker() {
  const [states, setStates] = useState<BankState[]>([]);
  useEffect(() => {
    if (BANKS.length < 2) return;
    const read = () => void bankStates().then(setStates, () => undefined);
    read();
    const timer = window.setInterval(read, 5000);
    return () => window.clearInterval(timer);
  }, []);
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
              <Popover.Close asChild key={bank.key}>
                <button type="button" className={clsx(MENU_ROW, "h-auto py-2")} onClick={() => (chosen ? undefined : switchBank(bank.key))}>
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
            );
          })}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

import { ChevronDown } from "lucide-react";
import { Popover } from "radix-ui";
import { DESKTOP } from "../api";
import { BANK, deviceName } from "./banks";
import { DeviceIcon, DeviceList } from "./DeviceList";

/**
 * The desktop app's library chooser, in the top row: the device whose library the window shows ("This device", or
 * "Cloud (fornax)" after the ssh host, or the name given it), and the list of devices (DeviceList).
 */
export function DevicePicker() {
  if (!DESKTOP || !BANK) return null;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Library on ${deviceName(BANK)}`}
          className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 text-[13px] text-[var(--color-ink-muted)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]"
        >
          <DeviceIcon bank={BANK} />
          <span className="hidden max-w-[180px] truncate sm:inline">{deviceName(BANK)}</span>
          <ChevronDown size={13} strokeWidth={1.7} className="text-[var(--color-ink-faint)]" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="glass z-50 min-w-[260px] rounded-[var(--radius-menu)] p-1">
          <DeviceList />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

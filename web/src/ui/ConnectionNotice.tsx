import { Popover } from "radix-ui";
import { useEffect, useRef } from "react";
import { BANK, cameBack, deviceName, retryBank } from "./banks";
import { useBankStates } from "./DeviceList";
import { ChangeDevice, NotConnected, PRIMARY, QUIET } from "./NotConnected";

/**
 * On every page, while the device it shows is not connected: a small card at the foot of the window that leaves the page as it is, says so, and holds Reconnect and Change device. What only the user can settle is behind Details. When the device is back, pages that showed a failure load again.
 */
export function ConnectionNotice() {
  const { states, read } = useBankStates();
  const here = states.find((each) => each.key === BANK?.key);
  const down = useRef(false);
  const state = here?.state;
  useEffect(() => {
    if (down.current && state === "ready") cameBack();
    if (state) down.current = state !== "ready";
  }, [state]);
  if (!here || !BANK || state === "ready") return null;
  const name = deviceName(BANK);
  const failed = state === "failed";
  return (
    <div role="status" className="glass fixed bottom-4 left-1/2 z-[60] flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-[var(--radius-menu)] p-1.5 pl-3 text-[13px] text-[var(--color-ink)]">
      <span className="mr-1.5">
        {failed ? `${name} is not connected.${here.again ? " It is tried again by itself." : ""}` : state === "installing" ? `Setting up paperbank on ${name}: ${here.step ?? ""}` : state === "updating" ? `Updating paperbank on ${name}` : `Connecting to ${name}`}
      </span>
      {failed ? <button type="button" onClick={() => void retryBank(BANK!.key).then(read, read)} className={PRIMARY}>Reconnect</button> : null}
      <ChangeDevice />
      {failed && !here.again ? (
        <Popover.Root>
          <Popover.Trigger asChild>
            <button type="button" className={QUIET}>Details</button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content sideOffset={10} collisionPadding={12} className="glass z-[65] max-h-[70vh] w-[min(520px,calc(100vw-24px))] overflow-y-auto rounded-[var(--radius-menu)] p-4">
              <NotConnected state={here} onAsIs={() => undefined} />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      ) : null}
    </div>
  );
}

import { BookOpen, Focus, Link2, LocateFixed, type LucideIcon } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { MENU_ROW } from "../../ui/controls";

/** The menu of a paper on the Links map, where it was right-clicked. */
export function LinkMenu({ at, placed, onClose, onOpen, onJoin, onAlone, onFree }: {
  at: { x: number; y: number };
  placed: boolean;
  onClose: () => void;
  onOpen: () => void;
  onJoin: () => void;
  onAlone: () => void;
  onFree: () => void;
}) {
  const items: { label: string; icon: LucideIcon; run: () => void }[] = [
    { label: "Open", icon: BookOpen, run: onOpen },
    { label: "Link to…", icon: Link2, run: onJoin },
    { label: "Only its links", icon: Focus, run: onAlone },
    ...(placed ? [{ label: "Let it move", icon: LocateFixed, run: onFree }] : []),
  ];
  return (
    <DropdownMenu.Root open modal={false} onOpenChange={(open) => !open && onClose()}>
      <DropdownMenu.Trigger asChild>
        <span aria-hidden="true" className="pointer-events-none fixed size-0" style={{ left: at.x, top: at.y }} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={0} collisionPadding={8} onCloseAutoFocus={(event) => event.preventDefault()} className="glass z-50 flex min-w-[180px] flex-col rounded-[var(--radius-menu)] p-1 outline-none">
          {items.map(({ label, icon: Icon, run }) => (
            <DropdownMenu.Item
              key={label}
              onSelect={() => {
                onClose();
                run();
              }}
              className={`${MENU_ROW} cursor-default outline-none data-[highlighted]:bg-[var(--color-hover)]`}
            >
              <Icon size={15} strokeWidth={1.6} aria-hidden="true" />
              {label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

import clsx from "clsx";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { DESKTOP, api, type Settings } from "../api";
import { DeviceSettings } from "./DeviceSettings";
import { SyncSettings } from "./SyncSettings";
import { forgetCitations } from "../ui/citations";
import { toast } from "../ui/toast";
import { TopBar } from "../ui/TopBar";
import { setStraightPans, straightPans } from "../reader/straightPans";
import { centreZoomOut, setCentreZoomOut } from "../reader/zoomPrefs";
import { Scroller } from "../ui/Scroller";

function Switch({ on, name, about, onChange }: { on: boolean; name: string; about: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center gap-4 rounded-[var(--radius-control)] px-3 py-3 text-left transition-colors hover:bg-[var(--color-whisper)]">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[14px] font-medium text-[var(--color-ink)]">{name}</span>
        <span className="text-[13px] text-[var(--color-ink-muted)]">{about}</span>
      </span>
      <span aria-hidden className={clsx("relative h-5 w-9 shrink-0 rounded-full transition-colors", on ? "bg-[var(--color-ink)]" : "bg-[var(--color-line)]")}>
        <span className={clsx("absolute top-0.5 size-4 rounded-full bg-[var(--color-canvas)] shadow transition-[left]", on ? "left-[18px]" : "left-0.5")} />
      </span>
    </button>
  );
}

/** The reader's choices. Reading: whether pans keep straight and whether a zoom out centres the pages (both kept on this screen).  The citation format is the style of the reference the Cite menu shows and copies; each style is shown on one built-in paper. */
export function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [centre, setCentre] = useState(centreZoomOut);
  const [straight, setStraight] = useState(straightPans);

  useEffect(() => {
    document.title = "Settings";
    api.settings().then(setSettings, (reason: Error) => toast(reason.message, "danger"));
  }, []);

  const choose = (key: string) => {
    if (!settings || key === settings.cite_style) return;
    const before = settings;
    setSettings({ ...settings, cite_style: key });
    forgetCitations();
    api.saveSettings({ cite_style: key }).then(
      (saved) => setSettings(saved),
      (reason: Error) => {
        setSettings(before);
        toast(reason.message, "danger");
      },
    );
  };

  return (
    <Scroller className="h-full">
      <TopBar place="settings" />
      <main className="mx-auto box-content max-w-[860px] px-4 pb-24 pt-6 sm:px-6">
        <h1 className="px-3 text-[22px] font-semibold tracking-[-0.01em] text-[var(--color-ink)]">Settings</h1>
        <section className="mt-8">
          <h2 className="mb-2 px-3 text-[12px] font-medium text-[var(--color-ink-faint)]">Reading</h2>
          <Switch
            on={straight}
            name="Keep pans straight"
            about="A pan of a zoomed page that runs nearly straight up, down or across stays on that line; the more it leans, the more of the lean moves the page. Off: a pan moves the page exactly as your hand does."
            onChange={(on) => {
              setStraightPans(on);
              setStraight(on);
            }}
          />
          <Switch
            on={centre}
            name="Centre pages when zoomed out"
            about="Off: a zoom out leaves the page where it was, so the spot you are reading does not jump."
            onChange={(on) => {
              setCentreZoomOut(on);
              setCentre(on);
            }}
          />
        </section>
        {DESKTOP ? <DeviceSettings /> : null}
        {DESKTOP ? <SyncSettings /> : null}
        <section className="mt-8">
          <h2 className="mb-2 px-3 text-[12px] font-medium text-[var(--color-ink-faint)]">Citation format</h2>
          <div role="radiogroup" aria-label="Citation format" className="flex flex-col">
            {settings?.cite_styles.map((style) => {
              const chosen = style.key === settings.cite_style;
              return (
                <button
                  key={style.key}
                  type="button"
                  role="radio"
                  aria-checked={chosen}
                  onClick={() => choose(style.key)}
                  className={clsx(
                    "grid grid-cols-[1fr_20px] items-start gap-x-4 gap-y-1 rounded-[var(--radius-control)] px-3 py-3 text-left transition-colors sm:grid-cols-[200px_1fr_20px]",
                    chosen ? "bg-[var(--color-hover)]" : "hover:bg-[var(--color-whisper)]",
                  )}
                >
                  <span className="text-[14px] font-medium text-[var(--color-ink)]">{style.label}</span>
                  <span className="col-start-1 row-start-2 min-w-0 font-[family-name:var(--font-read)] sm:col-start-2 sm:row-start-1 text-[14px] leading-relaxed text-[var(--color-ink-muted)]">
                    {style.example ?? ""}
                  </span>
                  <span className="col-start-2 row-start-1 flex size-5 items-center justify-center sm:col-start-3">
                    {chosen ? <Check size={16} strokeWidth={2} className="text-[var(--color-ink)]" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </Scroller>
  );
}

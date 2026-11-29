import clsx from "clsx";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type Settings } from "../api";
import { forgetCitations } from "../ui/citations";
import { toast } from "../ui/toast";
import { TopBar } from "../ui/TopBar";

/** The reader's choices. The citation format is the style of the reference the Cite menu shows and copies; each style is shown on the paper read last. */
export function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);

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
    <div className="h-full overflow-y-auto">
      <TopBar place="settings" />
      <main className="mx-auto box-content max-w-[860px] px-4 pb-24 pt-6 sm:px-6">
        <h1 className="px-3 text-[22px] font-semibold tracking-[-0.01em] text-[var(--color-ink)]">Settings</h1>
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
    </div>
  );
}

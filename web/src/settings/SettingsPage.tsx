import clsx from "clsx";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { DESKTOP, api, type Settings } from "../api";
import { setStraightPans, straightPans } from "../reader/straightPans";
import { centreZoomOut, setCentreZoomOut } from "../reader/zoomPrefs";
import { appTextSize, setAppTextSize, TEXT_SIZES } from "../ui/appTextSize";
import { forgetCitations } from "../ui/citations";
import { deviceName, BANKS } from "../ui/banks";
import { Scroller } from "../ui/Scroller";
import { toast } from "../ui/toast";
import { TopBar } from "../ui/TopBar";
import { DeviceSettings } from "./DeviceSettings";
import { ZoteroSettings } from "./ZoteroSettings";
import { Fold, Group, Row, Segments, Switch } from "./parts";

/**
 * Settings (spec/app/settings.md), compact and few, as Apple's guidance for settings asks: General (the app's text
 * size, desktop app only), Reading (two switches), Library (filing workers, kept in the library shown), then what is
 * set once and rarely looked at again, folded, each
 * showing its current value while closed: the citation format, Zotero (import and export, with their progress), and in the desktop app the devices (with sync between them).
 */
export function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [centre, setCentre] = useState(centreZoomOut);
  const [straight, setStraight] = useState(straightPans);
  const [size, setSize] = useState(appTextSize);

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
  const style = settings?.cite_styles.find((each) => each.key === settings.cite_style)?.label;
  const workers = settings?.ingest_jobs;
  const saveWorkers = (jobs: number) => {
    if (!settings) return;
    const before = settings;
    setSettings({ ...settings, ingest_jobs: jobs });
    api.saveSettings({ ingest_jobs: jobs }).then(setSettings, (reason: Error) => {
      setSettings(before);
      toast(reason.message, "danger");
    });
  };

  return (
    <Scroller className="h-full">
      <TopBar place="settings" />
      <main className="mx-auto box-content max-w-[640px] px-4 pb-24 pt-6 sm:px-6">
        <h1 className="px-3.5 text-[22px] font-semibold tracking-[-0.01em] text-[var(--color-ink)]">Settings</h1>
        {DESKTOP ? (
          <Group title="General">
            <Row name="Text size" about="The whole app, words and pages alike">
              <Segments
                label="Text size"
                options={TEXT_SIZES}
                value={size}
                show={(each) => `${Math.round(each * 100)}%`}
                onChange={(each) => {
                  setAppTextSize(each);
                  setSize(each);
                }}
              />
            </Row>
          </Group>
        ) : null}
        <Group title="Reading">
          <Row name="Keep pans straight" about="A pan of a zoomed page that runs nearly straight stays on its line">
            <Switch
              on={straight}
              name="Keep pans straight"
              onChange={(on) => {
                setStraightPans(on);
                setStraight(on);
              }}
            />
          </Row>
          <Row name="Centre pages when zoomed out" about="Off: a zoom out leaves the page where it was">
            <Switch
              on={centre}
              name="Centre pages when zoomed out"
              onChange={(on) => {
                setCentreZoomOut(on);
                setCentre(on);
              }}
            />
          </Row>
        </Group>
        {workers !== undefined ? (
          <Group title="Library">
            <Row name="Filing workers" about="Dropped papers read and looked up at once; each is then filed in turn">
              <Segments label="Filing workers" options={[...new Set([1, 2, 3, 5, 8, workers])].sort((a, b) => a - b)} value={workers} show={String} onChange={saveWorkers} />
            </Row>
          </Group>
        ) : null}
        <Fold title="Citation format" value={style}>
          <div role="radiogroup" aria-label="Citation format" className="flex flex-col divide-y divide-[var(--color-line)]">
            {settings?.cite_styles.map((each) => {
              const chosen = each.key === settings.cite_style;
              return (
                <button
                  key={each.key}
                  type="button"
                  role="radio"
                  aria-checked={chosen}
                  onClick={() => choose(each.key)}
                  className={clsx("flex w-full items-start gap-3 px-3.5 py-2 text-left", chosen ? "bg-[var(--color-hover)]" : "hover:bg-[var(--color-whisper)]")}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[13.5px] text-[var(--color-ink)]">{each.label}</span>
                    <span className="line-clamp-2 text-[12px] leading-snug text-[var(--color-ink-faint)]">{each.example ?? ""}</span>
                  </span>
                  <span className="flex size-5 shrink-0 items-center justify-center">{chosen ? <Check size={15} strokeWidth={2} className="text-[var(--color-ink)]" /> : null}</span>
                </button>
              );
            })}
          </div>
        </Fold>
        <Fold title="Zotero and Mendeley" value="Import and export">
          <ZoteroSettings />
        </Fold>
        {DESKTOP ? (
          <Fold title="Devices" value={BANKS.map(deviceName).join(", ")}>
            <DeviceSettings />
          </Fold>
        ) : null}
      </main>
    </Scroller>
  );
}

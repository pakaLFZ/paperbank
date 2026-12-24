import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from "@ui-sdk/react/slider";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { type ReactNode } from "react";
import type { Group } from "./graph";
import { DEFAULTS, differing, FORCES, LOOK, type Options } from "./options";

const GROUPS: { value: Options["group"]; label: string }[] = [
  { value: "clusters", label: "Clusters" },
  { value: "folders", label: "Folders" },
  { value: "none", label: "None" },
];
const QUIET = "h-8 w-full rounded-[var(--radius-control)] px-2 text-left text-[13px] text-[var(--color-ink)] hover:bg-[var(--color-hover)] disabled:text-[var(--color-ink-faint)] disabled:hover:bg-transparent";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-0.5 border-t border-[var(--color-line-soft)] pb-3 pt-2.5 first:border-t-0 first:pt-0.5">
      <h2 className="px-2 pb-1 text-[12px] font-medium text-[var(--color-ink-faint)]">{title}</h2>
      {children}
    </section>
  );
}

function Flag({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex h-8 cursor-default items-center justify-between rounded-[var(--radius-control)] px-2 text-[13px] hover:bg-[var(--color-hover)]">
      {label}
      <Switch checked={on} onCheckedChange={onChange} aria-label={label} className="pb-switch">
        <SwitchThumb className="pb-switch-thumb" />
      </Switch>
    </label>
  );
}

/** The left pane: how the map is drawn and how its springs pull; every change shows at once. The groups below their switch are the map's legend: pointing at one lights it, pressing it goes there. */
export function LinkOptions({ options, groups, hidden, placed, onChange, onGroup, onPointGroup, onRestore, onFree }: {
  options: Options;
  groups: Group[];
  hidden: boolean;
  placed: boolean;
  onChange: (options: Options) => void;
  onGroup: (group: Group) => void;
  onPointGroup: (key: string | null) => void;
  onRestore: () => void;
  onFree: () => void;
}) {
  const set = <K extends keyof Options>(key: K, value: Options[K]) => onChange({ ...options, [key]: value });
  const slider = ({ key, label, min, max, step }: (typeof FORCES)[number]) => (
    <div key={key} className="flex h-8 items-center gap-3 px-2 text-[13px]">
      <span className="w-[100px] shrink-0">{label}</span>
      <Slider value={options[key]} min={min} max={max} step={step} onValueChange={(value) => set(key, value as number)} className="pb-slider">
        <SliderControl className="pb-slider-control">
          <SliderTrack className="pb-slider-track">
            <SliderIndicator className="pb-slider-indicator" />
            <SliderThumb aria-label={label} className="pb-slider-thumb" />
          </SliderTrack>
        </SliderControl>
      </Slider>
    </div>
  );
  const named = groups.filter((group) => group.label);
  return (
    <div role="group" aria-label="Map options" className="flex flex-col">
      <Section title="Show">
        <Flag label="Arrows" on={options.arrows} onChange={(on) => set("arrows", on)} />
        <Flag label="Curved lines" on={options.curved} onChange={(on) => set("curved", on)} />
        <Flag label="Order by year" on={options.byYear} onChange={(on) => set("byYear", on)} />
        <Flag label="Size by citations" on={options.sized} onChange={(on) => set("sized", on)} />
        <Flag label="Orphans" on={options.unlinked} onChange={(on) => set("unlinked", on)} />
        {LOOK.map(slider)}
      </Section>
      <Section title="Forces">{FORCES.map(slider)}</Section>
      <Section title="Colour by">
        <SegmentedControl aria-label="Colour by" value={options.group} onValueChange={(value) => value && set("group", value as Options["group"])} className="pb-segmented mx-1 mb-1">
          <SegmentedControlIndicator className="pb-segmented-indicator" />
          {GROUPS.map((each) => (
            <SegmentedControlItem key={each.value} value={each.value} className="pb-segmented-item flex-1">
              {each.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        {named.length ? (
          <ul aria-label="Groups" onPointerLeave={() => onPointGroup(null)}>
            {named.map((group) => (
              <li key={group.key}>
                <button type="button" className={`${QUIET} flex items-center gap-2.5`} onPointerEnter={() => onPointGroup(group.key)} onFocus={() => onPointGroup(group.key)} onBlur={() => onPointGroup(null)} onClick={() => onGroup(group)}>
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: `var(--tone-${group.tone})` }} />
                  <span className="truncate">{group.label}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </Section>
      <Section title="Reset">
        <button type="button" className={QUIET} disabled={!Object.keys(differing(options)).length} onClick={() => onChange({ ...DEFAULTS })}>
          Restore defaults
        </button>
        <button type="button" className={QUIET} disabled={!placed} onClick={onFree}>
          Let every paper move
        </button>
        <button type="button" className={QUIET} disabled={!hidden} onClick={onRestore}>
          Bring back hidden links
        </button>
      </Section>
    </div>
  );
}

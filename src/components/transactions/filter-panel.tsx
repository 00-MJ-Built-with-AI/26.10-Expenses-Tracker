"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Search, SlidersHorizontal, X } from "lucide-react";

import { DateField } from "@/components/ui/date-field";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { useI18n } from "@/lib/i18n/provider";
import { displayName } from "@/lib/display";
import { addMonths, cycleRange, parts, plainDate, today } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { TRANSACTION_TYPES } from "@/lib/enums";

type Props = {
  monthStartDay: number;
  /** Paid entries matching the other filters, whether or not they're shown. */
  paidCount: number;
  paidShown: boolean;
  /** The grouped view adds up paid entries only, so there's nothing to tick. */
  canHidePaid: boolean;
};

const FILTER_KEYS = ["q", "from", "to", "type", "area", "category", "account", "min", "max"];

/**
 * Every filter, open, down the side of the screen. Each click applies at once:
 * nothing to open, and no "show results" to press afterwards.
 */
export function FilterPanel(props: Props) {
  return (
    <aside className="sticky top-6 hidden max-h-[calc(100vh-3rem)] overflow-y-auto rounded-2xl border border-line bg-surface p-4 lg:block">
      <FilterControls {...props} />
    </aside>
  );
}

/** A phone has no side to put them on, so the same filters open in a sheet. */
export function FilterButton(props: Props) {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const active = FILTER_KEYS.filter((key) => searchParams.get(key)).length;

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("btn-ghost w-full text-sm", active > 0 && "border-accent text-accent")}
      >
        <SlidersHorizontal className="size-4" />
        {t.common.filter}
        {active > 0 && ` (${active})`}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t.common.filter} onConfirm={() => setOpen(false)}>
        <div className="p-4">
          <FilterControls {...props} />
        </div>
      </Sheet>
    </div>
  );
}

/** The activity address, read and rewritten one filter at a time. */
export function useActivityQuery() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  // The page takes a moment to answer. Until it does, clicks build on what was
  // last asked for rather than on the address bar, or two quick ones would
  // cancel each other out.
  const url = searchParams.toString();
  const [query, setQuery] = useState(url);
  const [seen, setSeen] = useState(url);
  if (url !== seen) {
    setSeen(url);
    setQuery(url);
  }

  const params = new URLSearchParams(query);

  const set = (entries: Record<string, string | null>) => {
    const next = new URLSearchParams(query);
    for (const [key, value] of Object.entries(entries)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const text = next.toString();
    setQuery(text);
    startTransition(() => {
      // Replaced, not pushed: Back should leave the screen, not retrace every
      // filter that was tried on it.
      router.replace(text ? `/transactions?${text}` : "/transactions", { scroll: false });
    });
  };

  return { params, set, pending };
}

function FilterControls({ monthStartDay, paidCount, paidShown, canHidePaid }: Props) {
  const { t, locale, currency } = useI18n();
  const data = usePickerData();
  const { params, set, pending } = useActivityQuery();

  const get = (key: string) => params.get(key) ?? "";
  const toggle = (key: string, value: string) => set({ [key]: get(key) === value ? null : value });

  const thisCycle = cycleRange(today(), monthStartDay);
  const next = cycleRange(addMonths(thisCycle.start, 1), monthStartDay);
  const previous = cycleRange(addMonths(thisCycle.start, -1), monthStartDay);
  const { year } = parts(today());
  const periods = [
    { label: t.txn.allTime, start: "", end: "" },
    { label: t.txn.thisMonth, ...thisCycle },
    { label: t.txn.nextMonth, ...next },
    { label: t.txn.lastMonth, ...previous },
    { label: t.txn.thisYear, start: plainDate(year, 1, 1), end: plainDate(year, 12, 31) },
  ];

  const parents = new Set(data.categories.map((category) => category.parentId));
  const categories = data.categories.filter((category) => !parents.has(category.id));

  const active = FILTER_KEYS.some((key) => params.get(key));
  // These are never waiting to be paid, so hiding paid would leave nothing.
  const forced = get("type") === "transfer" || get("type") === "adjustment";

  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      {canHidePaid && (
        <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-surface2 px-3 py-2.5">
          <input
            type="checkbox"
            checked={forced || (pending ? get("paid") === "1" : paidShown)}
            disabled={forced}
            onChange={(event) => set({ paid: event.target.checked ? "1" : null })}
            className="size-4 accent-[color:rgb(var(--accent))]"
          />
          <span className="flex-1 text-sm font-medium">{t.txn.showPaid}</span>
          <span className="tnum text-xs text-muted">{paidCount}</span>
        </label>
      )}

      <TextFilter
        value={get("q")}
        onChange={(value) => set({ q: value })}
        placeholder={t.txn.searchHint}
        label={t.common.search}
        icon={<Search className="size-4" />}
      />

      <Group title={t.txn.when}>
        {periods.map((period) => (
          <Choice
            key={period.label}
            active={get("from") === period.start && get("to") === period.end}
            onClick={() => set({ from: period.start || null, to: period.end || null })}
          >
            {period.label}
          </Choice>
        ))}
        <div className="mt-1 grid w-full grid-cols-1 gap-1.5">
          {(["from", "to"] as const).map((key) => (
            <div key={key} className="flex items-center gap-2 text-sm">
              <span className="w-9 shrink-0 text-xs text-muted">{t.common[key]}</span>
              <DateField
                value={get(key) || null}
                onChange={(value) => set({ [key]: value })}
                onClear={() => set({ [key]: null })}
                variant="field"
                label={t.common[key]}
                placeholder={t.txn.anyDate}
                className="min-w-0 flex-1 py-1.5 text-sm"
              />
            </div>
          ))}
        </div>
      </Group>

      <Group title={t.common.area}>
        {data.areas.map((area) => (
          <Choice key={area.id} active={get("area") === area.id} onClick={() => toggle("area", area.id)} color={area.color} icon={area.icon}>
            {displayName(area, locale)}
          </Choice>
        ))}
      </Group>

      <Group title={t.quickAdd.payment}>
        {data.accounts.map((account) => (
          <Choice key={account.id} active={get("account") === account.id} onClick={() => toggle("account", account.id)} color={account.color} icon={account.icon}>
            {displayName(account, locale)}
          </Choice>
        ))}
      </Group>

      <Group title={t.common.type}>
        {TRANSACTION_TYPES.map((type) => (
          <Choice key={type} active={get("type") === type} onClick={() => toggle("type", type)}>
            {t.txn[type]}
          </Choice>
        ))}
      </Group>

      <Group title={t.txn.amountRange}>
        <div className="grid w-full grid-cols-2 gap-1.5">
          {(["min", "max"] as const).map((key) => (
            <TextFilter
              key={key}
              value={get(key)}
              onChange={(value) => set({ [key]: value })}
              placeholder={`${key === "min" ? t.common.from : t.common.to} (${currency})`}
              label={key === "min" ? t.common.from : t.common.to}
              numeric
            />
          ))}
        </div>
      </Group>

      <Group title={t.common.category}>
        {categories.map((category) => (
          <Choice key={category.id} active={get("category") === category.id} onClick={() => toggle("category", category.id)} color={category.color} icon={category.icon}>
            {displayName(category, locale)}
          </Choice>
        ))}
      </Group>

      <div className="flex gap-2 border-t border-line pt-3">
        <button
          type="button"
          disabled={!active}
          onClick={() => set(Object.fromEntries(FILTER_KEYS.map((key) => [key, null])))}
          className="btn-ghost flex-1 px-2 py-2 text-sm"
        >
          <X className="size-4" />
          {t.txn.clearFilters}
        </button>
        <a
          href={`/api/export${params.toString() ? `?${params}` : ""}`}
          title={t.txn.exportCsv}
          aria-label={t.txn.exportCsv}
          className="btn-ghost px-3 py-2"
        >
          <Download className="size-4" />
        </a>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title}>
      <span className="label">{title}</span>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Choice({
  active,
  onClick,
  icon,
  color,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon?: string;
  color?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[13px] transition",
        active
          ? "border-accent bg-accent font-medium text-white"
          : "border-line bg-surface2 text-ink hover:border-accent/60",
      )}
    >
      {icon && (
        <span style={active ? undefined : { color }}>
          <Icon name={icon} className="size-3.5" />
        </span>
      )}
      {children}
    </button>
  );
}

/** Applies a moment after typing stops. */
function TextFilter({
  value,
  onChange,
  placeholder,
  label,
  icon,
  numeric,
}: {
  value: string;
  onChange: (value: string | null) => void;
  placeholder: string;
  label: string;
  icon?: ReactNode;
  numeric?: boolean;
}) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  const timer = useRef<number | undefined>(undefined);

  // Only a change from outside — "clear filters" — replaces what's typed.
  if (value !== seen) {
    setSeen(value);
    if (value !== text.trim()) setText(value);
  }

  const send = (next: string, wait: number) => {
    setText(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onChange(next.trim() || null), wait);
  };

  return (
    <div className="relative">
      {icon && (
        <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-muted">{icon}</span>
      )}
      <input
        value={text}
        onChange={(event) => send(event.target.value, 350)}
        onKeyDown={(event) => {
          if (event.key === "Enter") send(text, 0);
        }}
        inputMode={numeric ? "decimal" : undefined}
        placeholder={placeholder}
        aria-label={label}
        className={cn("field py-2 text-sm", icon && "ps-9", numeric && "tnum")}
      />
    </div>
  );
}

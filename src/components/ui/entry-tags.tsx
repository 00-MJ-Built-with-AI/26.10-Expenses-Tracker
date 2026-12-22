"use client";

import { type ReactNode } from "react";

import { Icon, IconBadge } from "./icon";
import { TagMenu, type TagOption } from "./tag-menu";
import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { useI18n } from "@/lib/i18n/provider";
import { displayName } from "@/lib/display";
import { cn } from "@/lib/cn";

type Tagged = {
  id: string;
  name: string;
  nameAr: string | null;
  shortName?: string | null;
  color: string;
  icon?: string;
};

const PILL =
  "inline-flex items-center gap-1 rounded-md bg-surface2 px-1.5 py-0.5 text-[11px] leading-none text-ink/80 transition hover:bg-line hover:text-ink";
const EMPTY = "border border-dashed border-line bg-transparent text-muted";

type Kind = "expense" | "income";

/** Categories that can be chosen: the right kind, and not a group of others. */
function useCategoryOptions(kind: Kind): TagOption[] {
  const { locale } = useI18n();
  const { categories } = usePickerData();
  const parents = new Set(categories.map((item) => item.parentId));
  return categories
    .filter((item) => (item.kind === kind || item.kind === "both") && !parents.has(item.id))
    .map((item) => ({ id: item.id, label: displayName(item, locale), icon: item.icon, color: item.color }));
}

/** Account, category, area, in that order. Click any of them to change it. */
export function EntryTags({
  account,
  area,
  category = null,
  onAccount,
  onArea,
  onCategory,
  kind = "expense",
  moneyOnly,
  accountClearable,
  footer,
  className,
}: {
  account: Tagged | null;
  area: Tagged | null;
  category?: Tagged | null;
  onAccount: (id: string | null) => void;
  onArea: (id: string | null) => void;
  /** Left out for things without a category, like a debt. */
  onCategory?: (id: string | null) => void;
  kind?: Kind;
  /** Offer only accounts money can leave — a bill isn't paid from a card. */
  moneyOnly?: boolean;
  /** A payment always comes from somewhere; a debt needn't. */
  accountClearable?: boolean;
  footer?: ReactNode;
  className?: string;
}) {
  const { t, locale } = useI18n();
  const data = usePickerData();
  const categories = useCategoryOptions(kind);
  const accounts = moneyOnly ? data.accounts.filter((item) => item.type !== "card") : data.accounts;
  const options = (items: Tagged[], withIcon: boolean): TagOption[] =>
    items.map((item) => ({
      id: item.id,
      label: displayName(item, locale),
      color: item.color,
      icon: withIcon ? item.icon : undefined,
    }));

  return (
    <span className={cn("inline-flex max-w-full flex-wrap items-center gap-1", className)}>
      <TagMenu
        label={t.common.account}
        options={options(accounts, true)}
        value={account?.id ?? null}
        onPick={onAccount}
        clearable={accountClearable}
        footer={footer}
        className={cn(PILL, !account && EMPTY)}
      >
        {account ? (
          <>
            <span style={{ color: account.color }}>
              <Icon name={account.icon ?? "credit-card"} className="size-3" />
            </span>
            {displayName(account, locale)}
          </>
        ) : (
          `+ ${t.common.account}`
        )}
      </TagMenu>
      {onCategory && (
        <TagMenu
          label={t.common.category}
          options={categories}
          value={category?.id ?? null}
          onPick={onCategory}
          clearable
          footer={footer}
          className={cn(PILL, !category && EMPTY)}
        >
          {category ? (
            <>
              <span style={{ color: category.color }}>
                <Icon name={category.icon ?? "circle-ellipsis"} className="size-3" />
              </span>
              {displayName(category, locale)}
            </>
          ) : (
            `+ ${t.common.category}`
          )}
        </TagMenu>
      )}
      <TagMenu
        label={t.common.area}
        options={options(data.areas, false)}
        value={area?.id ?? null}
        onPick={onArea}
        clearable
        footer={footer}
        className={cn(PILL, !area && EMPTY)}
      >
        {area ? (
          <>
            <span className="size-1.5 rounded-full" style={{ backgroundColor: area.color }} />
            {displayName(area, locale)}
          </>
        ) : (
          `+ ${t.common.area}`
        )}
      </TagMenu>
    </span>
  );
}

/** The round icon at the start of a row, which is its category. Click to change it. */
export function CategoryTag({
  category,
  fallback,
  kind,
  onPick,
  footer,
}: {
  category: { id: string; icon: string; color: string } | null;
  /** Drawn when there's no category yet. */
  fallback: { icon: string; color: string } | null;
  kind: Kind;
  onPick: (id: string | null) => void;
  footer?: ReactNode;
}) {
  const { t } = useI18n();
  const options = useCategoryOptions(kind);

  return (
    <TagMenu
      label={t.common.category}
      options={options}
      value={category?.id ?? null}
      onPick={onPick}
      clearable
      footer={footer}
      className="shrink-0 rounded-full ring-accent/60 transition hover:ring-2"
    >
      <IconBadge name={category?.icon ?? fallback?.icon} color={category?.color ?? fallback?.color} />
    </TagMenu>
  );
}

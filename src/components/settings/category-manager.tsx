"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArchiveRestore, Plus, Trash2 } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { IconBadge } from "@/components/ui/icon";
import { OptionPicker, type Option } from "@/components/ui/option-picker";
import { AppearancePicker, PALETTE } from "./appearance-picker";
import { removeCategory, restoreCategory, saveCategory } from "@/app/actions/taxonomy";
import { useI18n } from "@/lib/i18n/provider";
import { displayName } from "@/lib/display";
import { cn } from "@/lib/cn";
import type { CategoryKind } from "@/lib/enums";

export type CategoryRecord = {
  id: string;
  name: string;
  nameAr: string | null;
  color: string;
  icon: string;
  kind: string;
  parentId: string | null;
  archived: boolean;
  _count: { transactions: number };
};

export function CategoryManager({ categories }: { categories: CategoryRecord[] }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [editing, setEditing] = useState<CategoryRecord | "new" | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const active = categories.filter((category) => !category.archived);
  const archived = categories.filter((category) => category.archived);
  const parents = active.filter((category) => !category.parentId);
  const childrenOf = (id: string) => active.filter((category) => category.parentId === id);

  return (
    <>
      <div className="flex flex-col gap-3">
        <button type="button" onClick={() => setEditing("new")} className="btn-primary md:self-start">
          <Plus className="size-4" />
          {t.categories.newCategory}
        </button>

        {active.length === 0 && (
          <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
            {t.categories.empty}
          </p>
        )}

        <div className="gap-3 md:columns-2 2xl:columns-3">
        {parents.map((parent) => {
          const children = childrenOf(parent.id);
          return (
            <div key={parent.id} className="card mb-3 break-inside-avoid p-1">
              <Row category={parent} onClick={() => setEditing(parent)} strong />
              {children.length > 0 && (
                <div className="ms-6 border-s border-line/60 ps-1">
                  {children.map((child) => (
                    <Row key={child.id} category={child} onClick={() => setEditing(child)} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
        </div>

        {archived.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setShowArchived((value) => !value)}
              className="text-sm text-muted"
            >
              {showArchived ? t.common.hideArchived : `${t.common.showArchived} (${archived.length})`}
            </button>

            {showArchived && (
              <div className="card divide-y divide-line/60 p-1">
                {archived.map((category) => (
                  <div key={category.id} className="flex items-center gap-3 px-2 py-2.5">
                    <IconBadge name={category.icon} color={category.color} className="opacity-50" />
                    <span className="min-w-0 flex-1 truncate text-muted">
                      {displayName(category, locale)}
                    </span>
                    <button
                      type="button"
                      aria-label={t.common.restore}
                      onClick={() =>
                        startTransition(async () => {
                          await restoreCategory(category.id);
                          router.refresh();
                        })
                      }
                      className="rounded-lg p-2 text-muted transition active:bg-surface2"
                    >
                      <ArchiveRestore className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {editing && (
        <CategoryEditor
          key={editing === "new" ? "new" : editing.id}
          category={editing === "new" ? null : editing}
          categories={active}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function Row({
  category,
  onClick,
  strong,
}: {
  category: CategoryRecord;
  onClick: () => void;
  strong?: boolean;
}) {
  const { locale } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start transition active:bg-surface2"
    >
      <IconBadge name={category.icon} color={category.color} size="sm" />
      <span className={cn("min-w-0 flex-1 truncate", strong && "font-medium")}>
        {displayName(category, locale)}
      </span>
      <span className="tnum text-xs text-muted">{category._count.transactions}</span>
    </button>
  );
}

function CategoryEditor({
  category,
  categories,
  onClose,
}: {
  category: CategoryRecord | null;
  categories: CategoryRecord[];
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showParentPicker, setShowParentPicker] = useState(false);

  const [name, setName] = useState(category?.name ?? "");
  const [nameAr, setNameAr] = useState(category?.nameAr ?? "");
  const [color, setColor] = useState(category?.color ?? PALETTE[0]);
  const [icon, setIcon] = useState(category?.icon ?? "tag");
  const [kind, setKind] = useState<CategoryKind>((category?.kind as CategoryKind) ?? "expense");
  const [parentId, setParentId] = useState<string | null>(category?.parentId ?? null);

  const hasChildren = category ? categories.some((c) => c.parentId === category.id) : false;

  // Only top-level categories can be groups, and a category can't be its own.
  const parentOptions: Option[] = categories
    .filter((c) => !c.parentId && c.id !== category?.id)
    .map((c) => ({ id: c.id, label: displayName(c, locale), icon: c.icon, color: c.color }));

  const parent = categories.find((c) => c.id === parentId) ?? null;

  const save = () => {
    if (pending) return;
    setError(null);
    if (!name.trim()) {
      setError(t.validation.required);
      return;
    }

    startTransition(async () => {
      const result = await saveCategory(category?.id ?? null, {
        name: name.trim(),
        nameAr: nameAr.trim() || null,
        color,
        icon,
        kind,
        parentId,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  };

  const remove = () => {
    startTransition(async () => {
      const result = await removeCategory(category!.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      if (result.data.archived) {
        setNotice(t.common.archivedNote);
        return;
      }
      onClose();
    });
  };

  const kinds: Array<[CategoryKind, string]> = [
    ["expense", t.categories.expenseKind],
    ["income", t.categories.incomeKind],
    ["both", t.categories.bothKind],
  ];

  return (
    <>
      <Sheet
        open={!showParentPicker}
        onClose={onClose}
        title={category ? t.categories.editCategory : t.categories.newCategory}
        onConfirm={save}
        action={
          category ? (
            <button
              type="button"
              onClick={remove}
              aria-label={t.common.delete}
              className="rounded-lg p-2 text-expense transition active:bg-surface2"
            >
              <Trash2 className="size-5" />
            </button>
          ) : null
        }
      >
        <div className="flex flex-col gap-4 p-4">
          <div className="flex items-center gap-3">
            <IconBadge name={icon} color={color} size="lg" />
            <div className="flex-1">
              <label className="label" htmlFor="cat-name">
                {t.common.name}
              </label>
              <input
                id="cat-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="field"
                autoFocus
              />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="cat-name-ar">
              {t.common.name} (العربية) <span className="normal-case">— {t.common.optional}</span>
            </label>
            <input
              id="cat-name-ar"
              value={nameAr}
              onChange={(event) => setNameAr(event.target.value)}
              dir="rtl"
              className="field"
            />
          </div>

          <div>
            <span className="label">{t.categories.parent}</span>
            <button
              type="button"
              disabled={hasChildren}
              onClick={() => setShowParentPicker(true)}
              className={cn("chip", parent ? "chip-active" : "border-dashed text-muted")}
            >
              {parent ? displayName(parent, locale) : t.categories.topLevel}
            </button>
            {hasChildren && (
              <p className="mt-1 text-xs text-muted">
                {t.categories.parent}: {t.categories.topLevel}
              </p>
            )}
          </div>

          <div>
            <span className="label">{t.common.type}</span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface2 p-1">
              {kinds.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setKind(value)}
                  className={cn(
                    "rounded-lg py-1.5 text-xs font-medium transition",
                    kind === value ? "bg-accent text-white" : "text-muted",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <AppearancePicker icon={icon} color={color} onIconChange={setIcon} onColorChange={setColor} />

          {notice && <p className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{notice}</p>}
          {error && <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}

          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn-ghost flex-1">
              {t.common.cancel}
            </button>
            <button type="button" onClick={save} disabled={pending} className="btn-primary flex-1">
              {pending ? t.common.saving : t.common.save}
            </button>
          </div>
        </div>
      </Sheet>

      <OptionPicker
        open={showParentPicker}
        onClose={() => setShowParentPicker(false)}
        title={t.categories.parent}
        options={parentOptions}
        selectedId={parentId}
        onSelect={setParentId}
        allowNone
        noneLabel={t.categories.topLevel}
      />
    </>
  );
}

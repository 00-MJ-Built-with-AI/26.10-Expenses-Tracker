"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArchiveRestore, Plus, Trash2 } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { IconBadge } from "@/components/ui/icon";
import { Grip, lifted, useSortable } from "@/components/ui/sortable";
import { AppearancePicker, PALETTE } from "./appearance-picker";
import { removeArea, restoreArea, saveArea } from "@/app/actions/taxonomy";
import { useI18n } from "@/lib/i18n/provider";
import { displayName } from "@/lib/display";
import { cn } from "@/lib/cn";

export type AreaRecord = {
  id: string;
  name: string;
  nameAr: string | null;
  color: string;
  icon: string;
  archived: boolean;
  _count: { transactions: number };
};

export function AreaManager({ areas }: { areas: AreaRecord[] }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [editing, setEditing] = useState<AreaRecord | "new" | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const active = areas.filter((area) => !area.archived);
  const archived = areas.filter((area) => area.archived);
  const sort = useSortable("Area", active.map((area) => area.id));

  return (
    <>
      <div className="flex flex-col gap-3">
        <button type="button" onClick={() => setEditing("new")} className="btn-primary md:self-start">
          <Plus className="size-4" />
          {t.areas.newArea}
        </button>

        {active.length === 0 && (
          <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
            {t.areas.empty}
          </p>
        )}

        <div className="grid gap-2 md:grid-cols-2 2xl:grid-cols-3">
          {sort.order.map((id) => {
            const area = active.find((a) => a.id === id);
            return area ? (
              <div
                key={id}
                {...sort.item(id)}
                className={cn("card flex items-center gap-2 ps-3 transition hover:border-accent/40", lifted(sort, id))}
              >
                <Grip sort={sort} id={id} />
                <button
                  type="button"
                  onClick={() => setEditing(area)}
                  className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pe-3 text-start"
                >
                  <IconBadge name={area.icon} color={area.color} />
                  <span className="min-w-0 flex-1 truncate font-medium">{displayName(area, locale)}</span>
                  <span className="tnum text-xs text-muted">{area._count.transactions}</span>
                </button>
              </div>
            ) : null;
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
                {archived.map((area) => (
                  <div key={area.id} className="flex items-center gap-3 px-2 py-2.5">
                    <IconBadge name={area.icon} color={area.color} className="opacity-50" />
                    <span className="min-w-0 flex-1 truncate text-muted">{displayName(area, locale)}</span>
                    <button
                      type="button"
                      aria-label={t.common.restore}
                      onClick={() =>
                        startTransition(async () => {
                          await restoreArea(area.id);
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
        <AreaEditor
          key={editing === "new" ? "new" : editing.id}
          area={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function AreaEditor({ area, onClose }: { area: AreaRecord | null; onClose: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [name, setName] = useState(area?.name ?? "");
  const [nameAr, setNameAr] = useState(area?.nameAr ?? "");
  const [color, setColor] = useState(area?.color ?? PALETTE[0]);
  const [icon, setIcon] = useState(area?.icon ?? "wallet");

  const save = () => {
    if (pending) return;
    setError(null);
    if (!name.trim()) {
      setError(t.validation.required);
      return;
    }

    startTransition(async () => {
      const result = await saveArea(area?.id ?? null, {
        name: name.trim(),
        nameAr: nameAr.trim() || null,
        color,
        icon,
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
      const result = await removeArea(area!.id);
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

  return (
    <Sheet
      open
      onClose={onClose}
      title={area ? t.areas.editArea : t.areas.newArea}
      onConfirm={save}
      action={
        area ? (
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
            <label className="label" htmlFor="area-name">
              {t.common.name}
            </label>
            <input
              id="area-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="field"
              autoFocus
            />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="area-name-ar">
            {t.common.name} (العربية) <span className="normal-case">— {t.common.optional}</span>
          </label>
          <input
            id="area-name-ar"
            value={nameAr}
            onChange={(event) => setNameAr(event.target.value)}
            dir="rtl"
            className="field"
          />
        </div>

        <AppearancePicker icon={icon} color={color} onIconChange={setIcon} onColorChange={setColor} />

        {notice && (
          <p className={cn("rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn")}>{notice}</p>
        )}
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
  );
}

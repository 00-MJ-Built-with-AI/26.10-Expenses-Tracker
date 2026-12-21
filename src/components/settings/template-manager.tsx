"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { IconBadge } from "@/components/ui/icon";
import { OptionPicker, type Option } from "@/components/ui/option-picker";
import { AppearancePicker } from "./appearance-picker";
import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { removeTemplate, saveTemplate } from "@/app/actions/templates";
import { useI18n } from "@/lib/i18n/provider";
import { displayName, displayTitle } from "@/lib/display";
import { parseAmount, toMajor } from "@/lib/money";
import { cn } from "@/lib/cn";

export type TemplateRecord = {
  id: string;
  title: string;
  titleAr: string | null;
  txType: string;
  amount: number | null;
  currency: string;
  icon: string;
  accountId: string | null;
  areaId: string | null;
  categoryId: string | null;
  note: string | null;
  useCount: number;
};

export function TemplateManager({ templates }: { templates: TemplateRecord[] }) {
  const { t, locale, money } = useI18n();
  const [editing, setEditing] = useState<TemplateRecord | "new" | null>(null);

  return (
    <>
      <div className="flex flex-col gap-3">
        <button type="button" onClick={() => setEditing("new")} className="btn-primary md:self-start">
          <Plus className="size-4" />
          {t.templates.newTemplate}
        </button>

        {templates.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line px-4 py-10 text-center">
            <p className="font-medium">{t.templates.empty}</p>
            <p className="mt-1 text-sm text-muted">{t.templates.emptyBody}</p>
          </div>
        ) : (
          <div className="grid gap-2 md:grid-cols-2 2xl:grid-cols-3">
            {templates.map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() => setEditing(template)}
                className="card flex w-full items-center gap-3 px-3 py-2.5 text-start transition hover:border-accent/40"
              >
                <IconBadge name={template.icon} color="#6c7fff" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{displayTitle(template, locale)}</span>
                  <span className="block text-xs text-muted">
                    {template.txType === "income" ? t.txn.income : t.txn.expense}
                  </span>
                </span>
                {template.amount != null && (
                  <span className="tnum shrink-0 font-medium">
                    {money(template.amount, { currency: template.currency, showCurrency: false })}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {editing && (
        <TemplateEditor
          key={editing === "new" ? "new" : editing.id}
          template={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function TemplateEditor({
  template,
  onClose,
}: {
  template: TemplateRecord | null;
  onClose: () => void;
}) {
  const { t, locale, currency } = useI18n();
  const data = usePickerData();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<"account" | "area" | "category" | null>(null);

  const [title, setTitle] = useState(template?.title ?? "");
  const [titleAr, setTitleAr] = useState(template?.titleAr ?? "");
  const [txType, setTxType] = useState<"expense" | "income">(
    (template?.txType as "expense" | "income") ?? "expense",
  );
  const [amount, setAmount] = useState(
    template?.amount != null ? String(toMajor(template.amount, template.currency)) : "",
  );
  const [icon, setIcon] = useState(template?.icon ?? "zap");
  const [accountId, setAccountId] = useState<string | null>(template?.accountId ?? null);
  const [areaId, setAreaId] = useState<string | null>(template?.areaId ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(template?.categoryId ?? null);
  const [note, setNote] = useState(template?.note ?? "");

  const toOptions = (
    items: Array<{ id: string; name: string; nameAr: string | null; icon: string; color: string }>,
  ): Option[] =>
    items.map((item) => ({
      id: item.id, label: displayName(item, locale), icon: item.icon, color: item.color,
    }));

  const selectedAccount = data.accounts.find((a) => a.id === accountId) ?? null;
  const selectedArea = data.areas.find((a) => a.id === areaId) ?? null;
  const selectedCategory = data.categories.find((c) => c.id === categoryId) ?? null;

  const save = () => {
    if (pending) return;
    setError(null);
    if (!title.trim()) {
      setError(t.validation.required);
      return;
    }

    startTransition(async () => {
      const result = await saveTemplate(template?.id ?? null, {
        title: title.trim(),
        titleAr: titleAr.trim() || null,
        txType,
        amount: amount ? parseAmount(amount, currency) : null,
        accountId,
        areaId,
        categoryId,
        note: note.trim() || null,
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

  return (
    <>
      <Sheet
        open={picker === null}
        onClose={onClose}
        title={template ? t.templates.editTemplate : t.templates.newTemplate}
        onConfirm={save}
        action={
          template ? (
            <button
              type="button"
              aria-label={t.common.delete}
              onClick={() =>
                startTransition(async () => {
                  await removeTemplate(template.id);
                  router.refresh();
                  onClose();
                })
              }
              className="rounded-lg p-2 text-expense transition active:bg-surface2"
            >
              <Trash2 className="size-5" />
            </button>
          ) : null
        }
      >
        <div className="flex flex-col gap-4 p-4">
          <div className="flex items-center gap-3">
            <IconBadge name={icon} color="#6c7fff" size="lg" />
            <div className="flex-1">
              <label className="label" htmlFor="tpl-title">
                {t.common.name}
              </label>
              <input
                id="tpl-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="field"
                autoFocus
              />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="tpl-title-ar">
              {t.common.name} (العربية) <span className="normal-case">— {t.common.optional}</span>
            </label>
            <input
              id="tpl-title-ar"
              value={titleAr}
              onChange={(event) => setTitleAr(event.target.value)}
              dir="rtl"
              className="field"
            />
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1">
            {(["expense", "income"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setTxType(value)}
                className={cn(
                  "rounded-lg py-1.5 text-xs font-medium transition",
                  txType === value ? "bg-accent text-white" : "text-muted",
                )}
              >
                {value === "income" ? t.txn.income : t.txn.expense}
              </button>
            ))}
          </div>

          <div>
            <label className="label" htmlFor="tpl-amount">
              {t.templates.amountOptional}
            </label>
            <input
              id="tpl-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="field tnum"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPicker("category")}
              className={cn("chip", selectedCategory ? "chip-active" : "border-dashed text-muted")}
            >
              {selectedCategory ? displayName(selectedCategory, locale) : t.quickAdd.pickCategory}
            </button>
            <button
              type="button"
              onClick={() => setPicker("account")}
              className={cn("chip", selectedAccount ? "chip-active" : "border-dashed text-muted")}
            >
              {selectedAccount ? displayName(selectedAccount, locale) : t.quickAdd.pickAccount}
            </button>
            <button
              type="button"
              onClick={() => setPicker("area")}
              className={cn("chip", selectedArea ? "chip-active" : "border-dashed text-muted")}
            >
              {selectedArea ? displayName(selectedArea, locale) : t.quickAdd.pickArea}
            </button>
          </div>

          <div>
            <label className="label" htmlFor="tpl-note">
              {t.common.note}
            </label>
            <input
              id="tpl-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="field"
            />
          </div>

          <AppearancePicker icon={icon} color="#6c7fff" onIconChange={setIcon} onColorChange={() => {}} />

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
        open={picker === "category"}
        onClose={() => setPicker(null)}
        title={t.common.category}
        options={toOptions(data.categories)}
        selectedId={categoryId}
        onSelect={setCategoryId}
        allowNone
        noneLabel={t.common.none}
      />
      <OptionPicker
        open={picker === "account"}
        onClose={() => setPicker(null)}
        title={t.common.account}
        options={toOptions(data.accounts)}
        selectedId={accountId}
        onSelect={setAccountId}
        allowNone
        noneLabel={t.common.none}
      />
      <OptionPicker
        open={picker === "area"}
        onClose={() => setPicker(null)}
        title={t.common.area}
        options={toOptions(data.areas)}
        selectedId={areaId}
        onSelect={setAreaId}
        allowNone
        noneLabel={t.common.none}
      />
    </>
  );
}

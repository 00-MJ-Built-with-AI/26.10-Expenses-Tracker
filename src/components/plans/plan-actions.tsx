"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Pause, Pencil, Play, Trash2, Zap } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { deletePlan, payOffPlanEarly, setPlanStatus } from "@/app/actions/plans";
import { useI18n } from "@/lib/i18n/provider";

export function PlanActions({
  planId,
  status,
  kind,
  remainingAmount,
  remainingCount,
  currency,
}: {
  planId: string;
  status: string;
  kind: string;
  remainingAmount: number;
  remainingCount: number;
  currency: string;
}) {
  const { t, money } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<"payoff" | "delete" | null>(null);

  const run = (fn: () => Promise<unknown>) => {
    startTransition(async () => {
      await fn();
      router.refresh();
    });
  };

  const canPayOff = kind === "installment" && remainingCount > 0;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Link href={`/plans/${planId}/edit`} className="btn-ghost flex-1 text-sm">
          <Pencil className="size-4" />
          {t.plans.editPlan}
        </Link>

        {status !== "completed" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => setPlanStatus(planId, status === "paused" ? "active" : "paused"))}
            className="btn-ghost flex-1 text-sm"
          >
            {status === "paused" ? <Play className="size-4" /> : <Pause className="size-4" />}
            {status === "paused" ? t.plans.resume : t.plans.pause}
          </button>
        )}

        {canPayOff && (
          <button
            type="button"
            disabled={pending}
            onClick={() => setConfirming("payoff")}
            className="btn-ghost flex-1 text-sm"
          >
            <Zap className="size-4 text-warn" />
            {t.installment.payEarly}
          </button>
        )}

        <button
          type="button"
          disabled={pending}
          onClick={() => setConfirming("delete")}
          className="btn-ghost text-sm"
          aria-label={t.plans.deletePlan}
        >
          <Trash2 className="size-4 text-expense" />
        </button>
      </div>

      <Sheet
        open={confirming === "payoff"}
        onClose={() => setConfirming(null)}
        title={t.installment.payEarly}
        onConfirm={() => {
          run(() => payOffPlanEarly(planId));
          setConfirming(null);
        }}
      >
        <div className="flex flex-col gap-4 p-4">
          <p className="text-sm text-muted">
            {t.installment.payEarlyBody(money(remainingAmount, { currency }), remainingCount)}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setConfirming(null)} className="btn-ghost flex-1">
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                run(() => payOffPlanEarly(planId));
                setConfirming(null);
              }}
              className="btn-primary flex-1"
            >
              {t.common.confirm}
            </button>
          </div>
        </div>
      </Sheet>

      <Sheet
        open={confirming === "delete"}
        onClose={() => setConfirming(null)}
        title={t.plans.deletePlan}
        onConfirm={() => {
          startTransition(async () => {
            await deletePlan(planId);
            router.push("/plans");
            router.refresh();
          });
          setConfirming(null);
        }}
      >
        <div className="flex flex-col gap-4 p-4">
          <p className="text-sm text-muted">{t.txn.deleteConfirmBody}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setConfirming(null)} className="btn-ghost flex-1">
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                startTransition(async () => {
                  await deletePlan(planId);
                  router.push("/plans");
                  router.refresh();
                });
                setConfirming(null);
              }}
              className="btn flex-1 bg-expense text-white"
            >
              {t.common.delete}
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}

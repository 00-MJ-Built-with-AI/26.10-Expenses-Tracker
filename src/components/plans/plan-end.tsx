"use client";

import { Flag, Infinity as Forever } from "lucide-react";

import { useI18n } from "@/lib/i18n/provider";
import type { PlanEnd as End } from "@/lib/installments";
import { cn } from "@/lib/cn";

/** "Goes on forever", or "34 left · last one Nov 28, 2029". Nothing once it's all paid. */
export function PlanEnd({ end, className }: { end: End; className?: string }) {
  const { t, date: formatDate } = useI18n();
  if (!end.forever && !end.last) return null;
  const Icon = end.forever ? Forever : Flag;

  return (
    <div className={cn("flex items-center gap-1.5 text-xs text-muted", className)}>
      <Icon className="size-3.5 shrink-0" />
      <span className="truncate">
        {end.forever ? t.plans.forever : t.plans.leftUntil(end.left, formatDate(end.last!, "medium"))}
      </span>
    </div>
  );
}

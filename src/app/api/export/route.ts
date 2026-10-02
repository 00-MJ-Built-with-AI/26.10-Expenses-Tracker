import { db } from "@/lib/db";
import { getWorkspace } from "@/lib/workspace";
import { buildWhere, parseFilters } from "@/lib/filters";
import { toMajor } from "@/lib/money";
import { today } from "@/lib/dates";

/** RFC 4180: wrap in quotes, and double any quote inside. */
function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * CSV export of whatever the transactions screen is currently showing — it
 * reads the same query parameters, so the file always matches the view.
 *
 * Amounts are written in MAJOR units (12.750, not 12750) because this file is
 * for humans and spreadsheets, not for re-import.
 */
export async function GET(request: Request) {
  const workspace = await getWorkspace();
  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams.entries());
  const filters = parseFilters(params, workspace.currency);

  const transactions = await db.transaction.findMany({
    where: buildWhere(workspace.id, filters),
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 10_000,
    select: {
      date: true, type: true, amount: true, currency: true, baseAmount: true,
      payee: true, note: true,
      account: { select: { name: true } },
      toAccount: { select: { name: true } },
      area: { select: { name: true } },
      category: { select: { name: true, parent: { select: { name: true } } } },
    },
  });

  const header = [
    "Date", "Type", "Amount", "Currency", `Amount (${workspace.currency})`,
    "Account", "To account", "Area", "Group", "Category", "Payee", "Note",
  ];

  const rows = transactions.map((transaction) =>
    [
      transaction.date,
      transaction.type,
      toMajor(transaction.amount, transaction.currency).toFixed(
        transaction.currency === "JOD" ? 3 : 2,
      ),
      transaction.currency,
      toMajor(transaction.baseAmount, workspace.currency).toFixed(
        workspace.currency === "JOD" ? 3 : 2,
      ),
      transaction.account?.name ?? "",
      transaction.toAccount?.name ?? "",
      transaction.area?.name ?? "",
      transaction.category?.parent?.name ?? "",
      transaction.category?.name ?? "",
      transaction.payee ?? "",
      transaction.note ?? "",
    ]
      .map(csvCell)
      .join(","),
  );

  // The BOM is what makes Excel read the file as UTF-8; without it Arabic
  // names arrive as mojibake.
  const csv = `﻿${[header.map(csvCell).join(","), ...rows].join("\r\n")}\r\n`;

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="masareef-${today()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

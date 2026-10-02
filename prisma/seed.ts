/**
 * Seeds a workspace with sensible starting data so the app is usable the moment
 * it opens. Everything here is renameable or deletable — it's a starting point,
 * not a fixture. Safe to run repeatedly: it does nothing if data already exists.
 */

import path from "node:path";
import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

// Matches Prisma 7: a relative file: URL resolves against the project root.
const raw = process.env.DATABASE_URL ?? "file:./dev.db";
const url = raw.startsWith("file:")
  ? path.resolve(process.cwd(), raw.slice("file:".length))
  : raw;

const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });

const AREAS = [
  { name: "Personal", nameAr: "شخصي", color: "#6c7fff", icon: "user" },
  { name: "Home", nameAr: "البيت", color: "#4caf7d", icon: "home" },
  { name: "Company", nameAr: "الشركة", color: "#f0a500", icon: "briefcase" },
];

const EXPENSE_CATEGORIES = [
  {
    name: "Housing", nameAr: "السكن", icon: "home", color: "#6c7fff",
    children: [
      { name: "Rent", nameAr: "الإيجار", icon: "key" },
      { name: "Electricity", nameAr: "الكهرباء", icon: "zap" },
      { name: "Water", nameAr: "الماء", icon: "droplet" },
      { name: "Internet", nameAr: "الإنترنت", icon: "wifi" },
      { name: "Gas", nameAr: "الغاز", icon: "flame" },
      { name: "Maintenance", nameAr: "الصيانة", icon: "wrench" },
    ],
  },
  {
    name: "Food", nameAr: "الطعام", icon: "utensils", color: "#e05c5c",
    children: [
      { name: "Groceries", nameAr: "البقالة", icon: "shopping-basket" },
      { name: "Restaurants", nameAr: "المطاعم", icon: "utensils" },
      { name: "Coffee", nameAr: "القهوة", icon: "coffee" },
    ],
  },
  {
    name: "Transport", nameAr: "المواصلات", icon: "car", color: "#4caf7d",
    children: [
      { name: "Fuel", nameAr: "الوقود", icon: "fuel" },
      { name: "Car maintenance", nameAr: "صيانة السيارة", icon: "wrench" },
      { name: "Taxi", nameAr: "تكسي", icon: "car-taxi-front" },
      { name: "Parking", nameAr: "المواقف", icon: "circle-parking" },
    ],
  },
  {
    name: "Health", nameAr: "الصحة", icon: "heart-pulse", color: "#ef5da8",
    children: [
      { name: "Pharmacy", nameAr: "الصيدلية", icon: "pill" },
      { name: "Doctor", nameAr: "الطبيب", icon: "stethoscope" },
      { name: "Insurance", nameAr: "التأمين", icon: "shield" },
    ],
  },
  {
    name: "Shopping", nameAr: "التسوق", icon: "shopping-bag", color: "#f0a500",
    children: [
      { name: "Clothes", nameAr: "الملابس", icon: "shirt" },
      { name: "Electronics", nameAr: "الإلكترونيات", icon: "smartphone" },
      { name: "Home goods", nameAr: "أدوات المنزل", icon: "lamp" },
    ],
  },
  {
    name: "Bills & Subscriptions", nameAr: "الفواتير والاشتراكات", icon: "receipt", color: "#8b5cf6",
    children: [
      { name: "Mobile", nameAr: "الهاتف", icon: "smartphone" },
      { name: "Streaming", nameAr: "الاشتراكات", icon: "tv" },
      { name: "Software", nameAr: "البرمجيات", icon: "app-window" },
    ],
  },
  { name: "Education", nameAr: "التعليم", icon: "graduation-cap", color: "#3b82f6", children: [] },
  { name: "Family", nameAr: "العائلة", icon: "users", color: "#14b8a6", children: [] },
  { name: "Charity", nameAr: "الصدقة", icon: "hand-heart", color: "#22c55e", children: [] },
  { name: "Other", nameAr: "أخرى", icon: "circle-ellipsis", color: "#8b90b8", children: [] },
];

const INCOME_CATEGORIES = [
  { name: "Salary", nameAr: "الراتب", icon: "banknote", color: "#4caf7d" },
  { name: "Business income", nameAr: "دخل العمل", icon: "briefcase", color: "#6c7fff" },
  { name: "Gifts", nameAr: "هدايا", icon: "gift", color: "#ef5da8" },
  { name: "Other income", nameAr: "دخل آخر", icon: "circle-plus", color: "#8b90b8" },
];

const ACCOUNTS = [
  { name: "Cash", nameAr: "نقداً", type: "cash", icon: "banknote", color: "#4caf7d" },
  { name: "Bank Account", nameAr: "الحساب البنكي", type: "bank", icon: "landmark", color: "#6c7fff" },
  {
    name: "Credit Card", nameAr: "بطاقة الائتمان", type: "card", icon: "credit-card", color: "#e05c5c",
    creditLimit: 2_000_000, // 2,000 JOD in fils
    statementDay: 25,
    dueDay: 10,
  },
];

async function main() {
  const existing = await db.workspace.findFirst();
  if (existing) {
    console.log(`Workspace "${existing.name}" already exists — nothing to seed.`);
    return;
  }

  const workspace = await db.workspace.create({
    data: { name: "My Money", currency: "JOD", locale: "en", monthStartDay: 1 },
  });

  await db.area.createMany({
    data: AREAS.map((area, index) => ({ ...area, workspaceId: workspace.id, sortOrder: index })),
  });

  let sortOrder = 0;
  for (const parent of EXPENSE_CATEGORIES) {
    const created = await db.category.create({
      data: {
        workspaceId: workspace.id,
        name: parent.name,
        nameAr: parent.nameAr,
        icon: parent.icon,
        color: parent.color,
        kind: "expense",
        sortOrder: sortOrder++,
      },
    });
    if (parent.children.length) {
      await db.category.createMany({
        data: parent.children.map((child, index) => ({
          workspaceId: workspace.id,
          parentId: created.id,
          name: child.name,
          nameAr: child.nameAr,
          icon: child.icon,
          color: parent.color,
          kind: "expense",
          sortOrder: index,
        })),
      });
    }
  }

  await db.category.createMany({
    data: INCOME_CATEGORIES.map((category, index) => ({
      ...category,
      workspaceId: workspace.id,
      kind: "income",
      sortOrder: index,
    })),
  });

  await db.account.createMany({
    data: ACCOUNTS.map((account, index) => ({
      ...account,
      workspaceId: workspace.id,
      currency: "JOD",
      openingBalance: 0,
      sortOrder: index,
    })),
  });

  // A starting rate so USD entries convert until a real one is entered.
  await db.exchangeRate.create({
    data: {
      workspaceId: workspace.id,
      fromCurrency: "USD",
      toCurrency: "JOD",
      rate: 0.709,
      date: new Date().toISOString().slice(0, 10),
    },
  });

  const counts = {
    areas: await db.area.count(),
    categories: await db.category.count(),
    accounts: await db.account.count(),
  };
  console.log(`Seeded workspace "${workspace.name}":`, counts);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });

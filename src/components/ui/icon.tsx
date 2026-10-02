"use client";

import {
  AppWindow, Banknote, Briefcase, Car, CarTaxiFront, CircleEllipsis, CircleParking,
  CirclePlus, Coffee, CreditCard, Droplet, Flame, Fuel, Gift, GraduationCap, HandHeart,
  HeartPulse, Home, Key, Lamp, Landmark, Pill, Receipt, Shield, Shirt, ShoppingBag,
  ShoppingBasket, Smartphone, Stethoscope, Tag, Tv, User, Users, Utensils, Wallet,
  Wifi, Wrench, Zap,
} from "lucide-react";

import { cn } from "@/lib/cn";

/**
 * Icons are stored as kebab-case names on categories/areas/accounts. Mapping
 * them explicitly (rather than importing lucide dynamically) keeps the icon set
 * curated and the bundle small — a dynamic import of all 1000+ lucide icons
 * would dwarf the rest of the app.
 */
const ICONS = {
  "app-window": AppWindow,
  banknote: Banknote,
  briefcase: Briefcase,
  car: Car,
  "car-taxi-front": CarTaxiFront,
  "circle-ellipsis": CircleEllipsis,
  "circle-parking": CircleParking,
  "circle-plus": CirclePlus,
  coffee: Coffee,
  "credit-card": CreditCard,
  droplet: Droplet,
  flame: Flame,
  fuel: Fuel,
  gift: Gift,
  "graduation-cap": GraduationCap,
  "hand-heart": HandHeart,
  "heart-pulse": HeartPulse,
  home: Home,
  key: Key,
  lamp: Lamp,
  landmark: Landmark,
  pill: Pill,
  receipt: Receipt,
  shield: Shield,
  shirt: Shirt,
  "shopping-bag": ShoppingBag,
  "shopping-basket": ShoppingBasket,
  smartphone: Smartphone,
  stethoscope: Stethoscope,
  tag: Tag,
  tv: Tv,
  user: User,
  users: Users,
  utensils: Utensils,
  wallet: Wallet,
  wifi: Wifi,
  wrench: Wrench,
  zap: Zap,
} as const;

export type IconName = keyof typeof ICONS;

export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export function Icon({
  name,
  className,
}: {
  name: string | null | undefined;
  className?: string;
}) {
  const Component = ICONS[(name ?? "tag") as IconName] ?? Tag;
  return <Component className={cn("size-4", className)} />;
}

/** Icon in a tinted round badge — the standard way categories appear in lists. */
export function IconBadge({
  name,
  color,
  className,
  size = "md",
}: {
  name: string | null | undefined;
  color?: string | null;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const box = size === "sm" ? "size-8" : size === "lg" ? "size-12" : "size-10";
  const glyph = size === "sm" ? "size-4" : size === "lg" ? "size-6" : "size-5";
  const tint = color ?? "#8b90b8";

  return (
    <span
      className={cn("flex shrink-0 items-center justify-center rounded-full", box, className)}
      style={{ backgroundColor: `${tint}22`, color: tint }}
    >
      <Icon name={name} className={glyph} />
    </span>
  );
}

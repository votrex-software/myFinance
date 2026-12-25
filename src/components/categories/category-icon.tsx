import {
  BriefcaseBusiness, Building2, Car, Circle, Clapperboard, GraduationCap, HeartPulse,
  House, Laptop, Lightbulb, Plane, ShoppingBag, TrendingUp, Utensils, type LucideIcon,
} from "lucide-react";
import type { CategoryIconName } from "@/lib/categories";

const icons: Record<CategoryIconName, LucideIcon> = {
  circle: Circle,
  utensils: Utensils,
  car: Car,
  "shopping-bag": ShoppingBag,
  house: House,
  lightbulb: Lightbulb,
  "heart-pulse": HeartPulse,
  clapperboard: Clapperboard,
  "graduation-cap": GraduationCap,
  plane: Plane,
  "briefcase-business": BriefcaseBusiness,
  "building-2": Building2,
  laptop: Laptop,
  "trending-up": TrendingUp,
};

export function CategoryIcon({ name, color }: { name: CategoryIconName; color: string }) {
  const Icon = icons[name];
  return <Icon aria-hidden="true" className="size-5" style={{ color }} />;
}

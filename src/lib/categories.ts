import { z } from "zod";

export const categoryIconLabels = {
  circle: "General",
  utensils: "Food",
  car: "Transportation",
  "shopping-bag": "Shopping",
  house: "Housing",
  lightbulb: "Utilities",
  "heart-pulse": "Healthcare",
  clapperboard: "Entertainment",
  "graduation-cap": "Education",
  plane: "Travel",
  "briefcase-business": "Work",
  "building-2": "Business",
  laptop: "Freelance",
  "trending-up": "Investment",
} as const;

export const categoryIconSchema = z.enum([
  "circle", "utensils", "car", "shopping-bag", "house", "lightbulb", "heart-pulse",
  "clapperboard", "graduation-cap", "plane", "briefcase-business", "building-2", "laptop", "trending-up",
]);
export type CategoryIconName = z.infer<typeof categoryIconSchema>;

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Enter a category name.").max(100, "Use at most 100 characters."),
  type: z.enum(["INCOME", "EXPENSE"]),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Choose a valid color.").toLowerCase(),
  icon: categoryIconSchema,
});
export type CategoryInput = z.infer<typeof categorySchema>;

export const defaultCategories = [
  { name: "Food", type: "EXPENSE", color: "#ea580c", icon: "utensils" },
  { name: "Transportation", type: "EXPENSE", color: "#2563eb", icon: "car" },
  { name: "Shopping", type: "EXPENSE", color: "#db2777", icon: "shopping-bag" },
  { name: "Housing", type: "EXPENSE", color: "#7c3aed", icon: "house" },
  { name: "Utilities", type: "EXPENSE", color: "#ca8a04", icon: "lightbulb" },
  { name: "Healthcare", type: "EXPENSE", color: "#dc2626", icon: "heart-pulse" },
  { name: "Entertainment", type: "EXPENSE", color: "#c026d3", icon: "clapperboard" },
  { name: "Education", type: "EXPENSE", color: "#4f46e5", icon: "graduation-cap" },
  { name: "Travel", type: "EXPENSE", color: "#0891b2", icon: "plane" },
  { name: "Other", type: "EXPENSE", color: "#64748b", icon: "circle" },
  { name: "Salary", type: "INCOME", color: "#059669", icon: "briefcase-business" },
  { name: "Business", type: "INCOME", color: "#0f766e", icon: "building-2" },
  { name: "Freelance", type: "INCOME", color: "#0284c7", icon: "laptop" },
  { name: "Investment Income", type: "INCOME", color: "#16a34a", icon: "trending-up" },
  { name: "Other", type: "INCOME", color: "#64748b", icon: "circle" },
] satisfies CategoryInput[];

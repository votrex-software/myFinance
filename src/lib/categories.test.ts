import { describe, expect, it } from "vitest";
import { categorySchema, defaultCategories } from "./categories";

describe("category validation", () => {
  it("accepts every default category and normalizes input", () => {
    for (const category of defaultCategories) expect(categorySchema.safeParse(category).success).toBe(true);
    expect(categorySchema.parse({ name: "  Meals  ", type: "EXPENSE", color: "#AABBCC", icon: "utensils" }))
      .toEqual({ name: "Meals", type: "EXPENSE", color: "#aabbcc", icon: "utensils" });
  });

  it.each([
    { name: " ", type: "EXPENSE", color: "#abcdef", icon: "circle" },
    { name: "Meals", type: "TRANSFER", color: "#abcdef", icon: "circle" },
    { name: "Meals", type: "EXPENSE", color: "red", icon: "circle" },
    { name: "Meals", type: "EXPENSE", color: "#abcdef", icon: "unknown" },
  ])("rejects invalid category input %#", (input) => {
    expect(categorySchema.safeParse(input).success).toBe(false);
  });
});

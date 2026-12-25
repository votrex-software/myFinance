import { z } from "zod";

export const accountTypes = {
  CASH: "Cash",
  BANK: "Bank",
  SAVINGS: "Savings",
  CREDIT_CARD: "Credit Card",
  OTHER: "Other",
} as const;

export const accountTypeSchema = z.enum(["CASH", "BANK", "SAVINGS", "CREDIT_CARD", "OTHER"]);
const currencies = new Set(Intl.supportedValuesOf("currency"));

export function currencyPrecision(currency: string): number | undefined {
  if (!currencies.has(currency)) return undefined;
  return currency === "MMK"
    ? 0
    : new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
}

export const accountSchema = z.object({
  name: z.string().trim().min(1, "Enter an account name.").max(100, "Use at most 100 characters."),
  type: accountTypeSchema,
  currency: z.string().trim().toUpperCase(),
  openingBalance: z.string().trim().max(64),
}).superRefine((account, context) => {
  const precision = currencyPrecision(account.currency);
  if (precision === undefined) {
    context.addIssue({ code: "custom", path: ["currency"], message: "Enter a supported ISO currency code." });
  }
  const match = /^-?(\d+)(?:\.(\d+))?$/.exec(account.openingBalance);
  if (!match || match[1].replace(/^0+/, "").length > 24) {
    context.addIssue({ code: "custom", path: ["openingBalance"], message: "Enter a valid opening balance with at most 24 whole digits." });
  } else if (precision !== undefined && (match[2]?.length ?? 0) > precision) {
    context.addIssue({
      code: "custom",
      path: ["openingBalance"],
      message: precision === 0 ? `${account.currency} requires whole units.` : `${account.currency} allows at most ${precision} decimal places.`,
    });
  }
});

export type AccountInput = z.infer<typeof accountSchema>;

export function formatAccountAmount(value: string, currency: string): string {
  const [whole, fraction = ""] = value.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const padded = fraction.padEnd(currencyPrecision(currency) ?? 0, "0");
  return `${grouped}${padded ? `.${padded}` : ""} ${currency}`;
}

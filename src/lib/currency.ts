const wholeNumberFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

export function formatMMK(amount: bigint): string {
  return `${wholeNumberFormatter.format(amount)} MMK`;
}

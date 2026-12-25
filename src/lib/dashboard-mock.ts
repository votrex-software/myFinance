// Illustrative values only; no data in this file comes from the database.
export const monthlyActivity = [
  { month: "Jan", income: 3200000, expense: 2200000 },
  { month: "Feb", income: 3500000, expense: 2550000 },
  { month: "Mar", income: 3300000, expense: 2360000 },
  { month: "Apr", income: 3850000, expense: 2680000 },
  { month: "May", income: 3600000, expense: 2400000 },
  { month: "Jun", income: 4250000, expense: 2750000 },
];

export const expenseBreakdown = [
  { name: "Housing", amount: 962500, share: "35%", color: "#23785f" },
  { name: "Food & dining", amount: 687500, share: "25%", color: "#78bca2" },
  { name: "Transport", amount: 412500, share: "15%", color: "#b1d6c6" },
  { name: "Shopping", amount: 412500, share: "15%", color: "#e6b66f" },
  { name: "Other", amount: 275000, share: "10%", color: "#e7e9e2" },
];

export const recentTransactions = [
  { name: "Monthly salary", category: "Income", date: "Jun 28, 2026", amount: "4250000", kind: "income" },
  { name: "City Grocer", category: "Food & dining", date: "Jun 26, 2026", amount: "84000", kind: "expense" },
  { name: "Home rent", category: "Housing", date: "Jun 24, 2026", amount: "962500", kind: "expense" },
  { name: "City transport", category: "Transport", date: "Jun 22, 2026", amount: "18000", kind: "expense" },
] as const;

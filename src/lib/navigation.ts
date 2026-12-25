import {
  ChartNoAxesCombined,
  CircleDollarSign,
  LayoutDashboard,
  Settings,
  Tags,
  Target,
  WalletCards,
} from "lucide-react";

export const navigation = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Transactions", href: "/transactions", icon: CircleDollarSign },
  { label: "Accounts", href: "/accounts", icon: WalletCards },
  { label: "Categories", href: "/categories", icon: Tags },
  { label: "Budgets", href: "/budgets", icon: Target },
  { label: "Reports", href: "/reports", icon: ChartNoAxesCombined },
  { label: "Settings", href: "/settings", icon: Settings },
] as const;

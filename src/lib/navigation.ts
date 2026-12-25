import {
  ChartNoAxesCombined,
  CircleDollarSign,
  LayoutDashboard,
  Settings,
  Tags,
  Target,
  WalletCards,
  UsersRound,
  HandCoins,
  Bell,
  CalendarClock,
} from "lucide-react";

export const navigation = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Contacts", href: "/contacts", icon: UsersRound },
  { label: "Debts", href: "/debts", icon: HandCoins },
  { label: "Reminders", href: "/reminders", icon: CalendarClock },
  { label: "Notifications", href: "/notifications", icon: Bell },
  { label: "Transactions", href: "/transactions", icon: CircleDollarSign },
  { label: "Accounts", href: "/accounts", icon: WalletCards },
  { label: "Categories", href: "/categories", icon: Tags },
  { label: "Budgets", href: "/budgets", icon: Target },
  { label: "Reports", href: "/reports", icon: ChartNoAxesCombined },
  { label: "Settings", href: "/settings", icon: Settings },
] as const;

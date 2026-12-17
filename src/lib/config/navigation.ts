import {
  Briefcase,
  Building2,
  LayoutDashboard,
  type LucideIcon,
  Settings,
  Sparkles,
  TrendingUp,
} from "lucide-react";

export interface NavItem {
  title: string;
  /** Short label for breadcrumbs and the collapsed sidebar tooltip */
  shortTitle: string;
  href: string;
  icon: LucideIcon;
  description: string;
  group: "primary" | "secondary";
}

export const NAV_ITEMS: NavItem[] = [
  {
    title: "Portfolio Overview",
    shortTitle: "Overview",
    href: "/",
    icon: LayoutDashboard,
    description: "Organization-wide performance across every portfolio and property.",
    group: "primary",
  },
  {
    title: "Asset Management",
    shortTitle: "Assets",
    href: "/asset-management",
    icon: TrendingUp,
    description: "Asset-level value, returns, capital structure and business plans.",
    group: "primary",
  },
  {
    title: "Portfolio Management",
    shortTitle: "Portfolios",
    href: "/portfolio-management",
    icon: Briefcase,
    description: "Fund and portfolio composition, allocation and budget performance.",
    group: "primary",
  },
  {
    title: "Property Management",
    shortTitle: "Properties",
    href: "/property-management",
    icon: Building2,
    description: "Rent rolls, tenants, work orders and vendors for each property.",
    group: "primary",
  },
  {
    title: "AI Operating Statement Analysis",
    shortTitle: "AI Analysis",
    href: "/ai-analysis",
    icon: Sparkles,
    description: "Upload operating statements and review variance analysis.",
    group: "primary",
  },
  {
    title: "Settings",
    shortTitle: "Settings",
    href: "/settings",
    icon: Settings,
    description: "Organization profile, members, roles and data connections.",
    group: "secondary",
  },
];

export function findNavItem(pathname: string): NavItem | undefined {
  if (pathname === "/") return NAV_ITEMS[0];
  return NAV_ITEMS.filter((item) => item.href !== "/").find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
}

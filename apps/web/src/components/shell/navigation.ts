import {
  Activity,
  LayoutDashboard,
  MonitorSmartphone,
  ScanLine,
  Tag,
  Package,
  Users,
  Briefcase,
  FileText,
  Percent,
  BarChart3,
  Globe,
  Settings,
  BrainCircuit,
  Building2,
  Truck,
  UserCog,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type NavStatus = "built" | "planned" | "disabled" | "not_implemented";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  status: NavStatus;
  phase?: string;
  description?: string;
  /** If specified, tenant must have at least one of these capabilities enabled. */
  capabilities?: string[];
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

export type ViewerRole = {
  tenantRole?: "OWNER" | "STAFF";
  membershipRole?: string | null;
};

const COUNTER_ITEM_IDS = new Set([
  "dashboard",
  "till",
  "pos",
  "sales",
  "cash",
  "customers",
  "khata",
  "offers",
  "inventory",
  "products",
]);

const INVENTORY_ITEM_IDS = new Set([
  "dashboard",
  "inventory",
  "products",
  "purchases",
  "suppliers",
  "operations",
  "reports",
]);

const ACCOUNTANT_ITEM_IDS = new Set([
  "dashboard",
  "sales",
  "cash",
  "customers",
  "khata",
  "purchases",
  "suppliers",
  "reports",
  "operations",
]);

/** Role-based default sidebar visibility when explicit per-user module overrides are unset. */
export function isNavItemVisibleForRole(itemId: string, viewer?: ViewerRole): boolean {
  if (!viewer) return true;
  if (viewer.tenantRole === "OWNER" || viewer.membershipRole === "STORE_MANAGER") return true;
  if (viewer.membershipRole === "INVENTORY_MANAGER") return INVENTORY_ITEM_IDS.has(itemId);
  if (viewer.membershipRole === "ACCOUNTANT") return ACCOUNTANT_ITEM_IDS.has(itemId);
  return COUNTER_ITEM_IDS.has(itemId);
}

export const NAVIGATION: NavSection[] = [
  {
    title: "Counter",
    items: [
      { id: "dashboard", label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, status: "built" },
      { id: "till", label: "Till", href: "/till", icon: ScanLine, status: "built", capabilities: ["RETAIL"], description: "Open a shift, pair the counter terminal, and close the till." },
      { id: "pos", label: "POS", href: "/pos", icon: MonitorSmartphone, status: "built", capabilities: ["RETAIL"] },
      { id: "sales", label: "Sales", href: "/sales", icon: Tag, status: "built" },
      { id: "cash", label: "Cash & Day Close", href: "/cash", icon: Wallet, status: "built", description: "Till floats, cash paid in and out, and counting each shift at close." },
    ],
  },
  {
    title: "Customers & Credit",
    items: [
      { id: "customers", label: "Customers", href: "/customers", icon: Users, status: "built" },
      {
        id: "khata",
        label: "Customer Due (Khata)",
        href: "/khata",
        icon: FileText,
        status: "built",
        description: "Track customer credit balances and record udhar collections.",
      },
      {
        id: "offers",
        label: "Offers & Loyalty",
        href: "/offers",
        icon: Percent,
        status: "built",
        description: "Store offers, festive promotions, and customer loyalty.",
        capabilities: ["RETAIL"],
      },
    ],
  },
  {
    title: "Stock & Suppliers",
    items: [
      { id: "inventory", label: "Inventory", href: "/inventory", icon: Package, status: "built" },
      { id: "products", label: "Products", href: "/products", icon: Briefcase, status: "built" },
      {
        id: "purchases",
        label: "Purchases",
        href: "/purchases",
        icon: Truck,
        status: "built",
        description: "Goods received from suppliers, with cost excluding GST and input GST.",
      },
      {
        id: "suppliers",
        label: "Suppliers",
        href: "/suppliers",
        icon: Building2,
        status: "built",
        description: "Who you buy stock from: contacts, GSTIN and status.",
      },
    ],
  },
  {
    title: "Reports & Channels",
    items: [
      {
        id: "reports",
        label: "Reports",
        href: "/reports",
        icon: BarChart3,
        status: "built",
        description: "Sales, payment mix, cashier and stock performance.",
      },
      { id: "operations", label: "Operations", href: "/operations", icon: Activity, status: "built", description: "Today at a glance: takings, tills, team, stock and approvals." },
      {
        id: "commerce",
        label: "Commerce Overview",
        href: "/commerce",
        icon: Globe,
        status: "built",
        description: "Flipkart seller connection, product mappings, and marketplace order sync.",
      },
      {
        id: "b2b",
        label: "Leads & Quotations",
        href: "/b2b",
        icon: Users,
        status: "built",
        description: "Wholesale leads, quotations and bulk orders.",
        capabilities: ["WHOLESALE"],
      },
      {
        id: "ai",
        label: "AI Command Center",
        href: "/ai",
        icon: BrainCircuit,
        status: "built",
        description: "Daily store briefing and suggested owner actions.",
      },
    ],
  },
  {
    title: "Shop Setup",
    items: [
      { id: "staff", label: "Staff", href: "/staff", icon: UserCog, status: "built", description: "Who works in this store and pending invitations." },
      { id: "stores", label: "Stores", href: "/stores", icon: Building2, status: "built", description: "Every store side by side: sales, margin and stock value." },
      {
        id: "settings",
        label: "Store & Settings",
        href: "/settings/terminals",
        icon: Settings,
        status: "built",
        description: "Store profile, terminals, receipts and integration settings.",
      },
    ],
  },
];

export const NAV_BY_HREF: ReadonlyMap<string, NavItem> = new Map(
  NAVIGATION.flatMap((section) => section.items).map((item) => [item.href, item]),
);

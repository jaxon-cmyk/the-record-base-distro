import { clsx } from "clsx";
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export const PLATFORM_ROLE_OPTIONS = [
  ["super_admin", "Super Admin"],
  ["admin", "Admin"],
  ["tenant_super_admin", "Tenant Owner"],
  ["tenant_admin", "Tenant Admin"],
  ["artist", "Artist"],
];

export function formatRoleLabel(role) {
  return PLATFORM_ROLE_OPTIONS.find(([value]) => value === role)?.[1] || role;
}

export type DocumentVisibility = "public" | "internal"

export function parseRoles(role: string | null | undefined): string[] {
  return (role ?? "user")
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean)
}

export function hasAnyRole(
  role: string | null | undefined,
  allowedRoles: string[]
): boolean {
  const userRoles = parseRoles(role)
  return allowedRoles.some((allowed) => userRoles.includes(allowed))
}

export function isAdminRole(role: string | null | undefined): boolean {
  return hasAnyRole(role, ["admin"])
}

export function canAccessFullChat(role: string | null | undefined): boolean {
  return hasAnyRole(role, ["admin", "manager", "user"])
}

export function canAccessInternalDocs(
  role: string | null | undefined
): boolean {
  return hasAnyRole(role, ["admin", "manager"])
}

export function normalizeVisibility(value: unknown): DocumentVisibility {
  return value === "internal" ? "internal" : "public"
}

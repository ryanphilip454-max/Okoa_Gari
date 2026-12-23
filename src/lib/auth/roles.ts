export type UserRole = "customer" | "driver";

export function isUserRole(value: unknown): value is UserRole {
  return value === "customer" || value === "driver";
}

export function getHomePath(role: UserRole) {
  return `/${role}`;
}

export function getSignInPath(role: UserRole) {
  return `/${role}/sign-in`;
}

export function getSignUpPath(role: UserRole) {
  return `/${role}/sign-up`;
}

export function getRoleLabel(role: UserRole) {
  return role === "customer" ? "Customer" : "Driver";
}

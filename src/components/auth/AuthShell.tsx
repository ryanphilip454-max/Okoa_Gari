import type { ReactNode } from "react";
import Link from "next/link";
import { Card } from "@/components/Card";
import { PageContainer } from "@/components/PageContainer";
import {
  getRoleLabel,
  getSignInPath,
  getSignUpPath,
  type UserRole,
} from "@/lib/auth/roles";
import styles from "./AuthShell.module.css";

type AuthMode = "sign-in" | "sign-up";

type AuthShellProps = {
  role: UserRole;
  mode: AuthMode;
  children: ReactNode;
};

const copy: Record<
  UserRole,
  Record<AuthMode, { title: string; description: string }>
> = {
  customer: {
    "sign-in": {
      title: "Customer sign in",
      description:
        "Sign in to request a tow, track your driver and view your receipts.",
    },
    "sign-up": {
      title: "Create a customer account",
      description:
        "Get help on the road and keep every tow request in one place.",
    },
  },
  driver: {
    "sign-in": {
      title: "Driver sign in",
      description:
        "Sign in to review nearby jobs and manage your availability.",
    },
    "sign-up": {
      title: "Create a driver account",
      description:
        "Join the Okoa Gari fleet and receive tow requests from motorists nearby.",
    },
  },
};

export function AuthShell({ role, mode, children }: AuthShellProps) {
  const roleLabel = getRoleLabel(role);
  const otherRole: UserRole = role === "customer" ? "driver" : "customer";
  const otherRoleLabel = getRoleLabel(otherRole);
  const isSignIn = mode === "sign-in";
  const pageCopy = copy[role][mode];

  return (
    <main className={styles.page}>
      <PageContainer>
        <div className={styles.content}>
          <header className={styles.header}>
            <p className={styles.eyebrow}>{roleLabel} account</p>
            <h1>{pageCopy.title}</h1>
            <p className={styles.lead}>{pageCopy.description}</p>
          </header>

          <Card>{children}</Card>

          <nav
            className={styles.links}
            aria-label={`${roleLabel} account options`}
          >
            <p>
              {isSignIn ? "New to Okoa Gari? " : "Already have an account? "}
              <Link
                href={isSignIn ? getSignUpPath(role) : getSignInPath(role)}
              >
                {isSignIn
                  ? `Create a ${roleLabel.toLowerCase()} account`
                  : "Sign in"}
              </Link>
            </p>
            <p>
              {isSignIn
                ? `Are you a ${otherRoleLabel.toLowerCase()}? `
                : `Need a ${otherRoleLabel.toLowerCase()} account? `}
              <Link
                href={
                  isSignIn
                    ? getSignInPath(otherRole)
                    : getSignUpPath(otherRole)
                }
              >
                {isSignIn
                  ? `${otherRoleLabel} sign in`
                  : `${otherRoleLabel} sign up`}
              </Link>
            </p>
          </nav>
        </div>
      </PageContainer>
    </main>
  );
}

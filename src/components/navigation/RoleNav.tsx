"use client";

import type { MouseEvent, ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Car01Icon,
  Home01Icon,
  Logout01Icon,
  Money03Icon,
  ReceiptTextIcon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";
import { BottomNav } from "@/components/BottomNav";
import { Sidebar } from "@/components/Sidebar";
import type { NavItem } from "@/components/nav";
import { signOut } from "@/app/auth/actions";
import styles from "./RoleNav.module.css";

export type RoleNavProps = {
  role: "customer" | "driver";
  /** Active item id: `home`, `payments`, `receipt` (customer) or `deposits` (driver). */
  active: string;
  /** Latest receipt URL for the customer Receipt shortcut. */
  latestReceiptHref?: string | null;
  children: ReactNode;
};

export function RoleNav({
  role,
  active,
  latestReceiptHref,
  children,
}: RoleNavProps) {
  const homeHref = role === "customer" ? "/customer" : "/driver";
  const paymentsHref =
    role === "customer" ? "/customer/payments" : "/driver/payments";

  function handleSignOut(event: MouseEvent) {
    event.preventDefault();
    void signOut();
  }

  const signOutItem: NavItem = {
    id: "sign-out",
    label: "Sign out",
    icon: Logout01Icon,
    href: `/${role}/sign-in`,
    onClick: handleSignOut,
  };

  const thirdItem: NavItem =
    role === "customer"
      ? {
          id: "receipt",
          label: "Receipt",
          icon: ReceiptTextIcon,
          href: latestReceiptHref ?? "/customer/payments",
          active: active === "receipt",
        }
      : {
          id: "deposits",
          label: "Deposits",
          icon: Money03Icon,
          href: "/driver/payments?kind=deposit",
          active: active === "deposits",
        };

  const bottomItems: [NavItem, NavItem, NavItem, NavItem] = [
    {
      id: "home",
      label: role === "customer" ? "Home" : "Jobs",
      icon: Home01Icon,
      href: homeHref,
      active: active === "home",
    },
    {
      id: "payments",
      label: "Payments",
      icon: Wallet01Icon,
      href: paymentsHref,
      active: active === "payments",
    },
    thirdItem,
    signOutItem,
  ];

  const ariaLabel =
    role === "customer" ? "Customer navigation" : "Driver navigation";

  return (
    <div className={styles.layout}>
      <div className={styles.sidebarSlot}>
        <Sidebar
          items={bottomItems}
          aria-label={ariaLabel}
          brand={
            <span className={styles.brand}>
              <HugeiconsIcon
                icon={Car01Icon}
                size={22}
                strokeWidth={2}
                aria-hidden="true"
                className={styles.brandIcon}
              />
              <span>Okoa Gari</span>
            </span>
          }
        />
      </div>
      <div className={styles.content}>{children}</div>
      <div className={styles.bottomSlot}>
        <BottomNav items={bottomItems} aria-label={ariaLabel} />
      </div>
    </div>
  );
}

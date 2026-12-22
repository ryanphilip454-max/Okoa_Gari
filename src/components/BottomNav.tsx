import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import type { NavItem } from "./nav";
import styles from "./BottomNav.module.css";

export type BottomNavProps = {
  items: readonly [NavItem, NavItem, NavItem, NavItem];
  /** Render in normal flow, always visible, for embedded previews. */
  inline?: boolean;
  className?: string;
  "aria-label"?: string;
};

function BottomNavItemContent({ item }: { item: NavItem }) {
  return (
    <>
      <HugeiconsIcon
        icon={item.icon}
        size={22}
        strokeWidth={1.8}
        className={styles.icon}
        aria-hidden="true"
      />
      <span className={styles.label}>{item.label}</span>
    </>
  );
}

export function BottomNav({
  items,
  inline = false,
  className,
  "aria-label": ariaLabel = "Primary",
}: BottomNavProps) {
  const classes = [styles.nav, inline ? styles.inline : "", className]
    .filter(Boolean)
    .join(" ");

  return (
    <nav aria-label={ariaLabel} className={classes}>
      <ul className={styles.list}>
        {items.map((item) => {
          const itemClasses = [styles.item, item.active ? styles.active : ""]
            .filter(Boolean)
            .join(" ");

          return (
            <li key={item.id} className={styles.listItem}>
              {item.href ? (
                <Link
                  href={item.href}
                  className={itemClasses}
                  aria-current={item.active ? "page" : undefined}
                  onClick={item.onClick}
                >
                  <BottomNavItemContent item={item} />
                </Link>
              ) : (
                <button
                  type="button"
                  className={itemClasses}
                  aria-current={item.active ? "page" : undefined}
                  onClick={item.onClick}
                >
                  <BottomNavItemContent item={item} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

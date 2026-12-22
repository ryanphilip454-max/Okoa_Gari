import type { ReactNode } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import type { NavItem } from "./nav";
import styles from "./Sidebar.module.css";

export type SidebarProps = {
  items: readonly NavItem[];
  brand?: ReactNode;
  footer?: ReactNode;
  /** Render in normal flow, always visible, for embedded previews. */
  inline?: boolean;
  className?: string;
  "aria-label"?: string;
};

function SidebarItemContent({ item }: { item: NavItem }) {
  return (
    <>
      <span className={styles.icon}>
        <HugeiconsIcon
          icon={item.icon}
          size={20}
          strokeWidth={1.8}
          aria-hidden="true"
        />
      </span>
      <span className={styles.label}>{item.label}</span>
    </>
  );
}

export function Sidebar({
  items,
  brand,
  footer,
  inline = false,
  className,
  "aria-label": ariaLabel = "Main navigation",
}: SidebarProps) {
  const classes = [styles.sidebar, inline ? styles.inline : "", className]
    .filter(Boolean)
    .join(" ");

  return (
    <aside className={classes}>
      {brand ? <div className={styles.brand}>{brand}</div> : null}
      <nav aria-label={ariaLabel} className={styles.nav}>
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
                    <SidebarItemContent item={item} />
                  </Link>
                ) : (
                  <button
                    type="button"
                    className={itemClasses}
                    aria-current={item.active ? "page" : undefined}
                    onClick={item.onClick}
                  >
                    <SidebarItemContent item={item} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
      {footer ? <div className={styles.footer}>{footer}</div> : null}
    </aside>
  );
}

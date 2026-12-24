"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowRight01Icon,
  Cancel01Icon,
  Menu01Icon,
} from "@hugeicons/core-free-icons";
import buttonStyles from "@/components/Button.module.css";
import styles from "./SiteNav.module.css";

const sectionLinks = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#services", label: "Services" },
  { href: "#pricing", label: "Pricing" },
  { href: "#drivers", label: "For drivers" },
];

function RequestTowLink({ className }: { className: string }) {
  return (
    <Link
      href="/customer"
      className={`${buttonStyles.button} ${buttonStyles.primary} ${className}`}
    >
      <span className={buttonStyles.content}>
        <span className={buttonStyles.label}>Request a tow</span>
        <HugeiconsIcon
          icon={ArrowRight01Icon}
          size={16}
          strokeWidth={2}
          color="currentColor"
          className={buttonStyles.icon}
          aria-hidden="true"
        />
      </span>
    </Link>
  );
}

export function SiteNav() {
  const [open, setOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setOpen(false);
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        menuButtonRef.current?.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    menuRef.current?.querySelector<HTMLAnchorElement>("a")?.focus();

    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Link
          href="/"
          className={styles.wordmark}
          aria-label="Okoa Gari, back to top"
        >
          Okoa Gari
        </Link>

        <nav aria-label="Primary" className={styles.desktopNav}>
          {sectionLinks.map((link) => (
            <a key={link.href} href={link.href} className={styles.desktopLink}>
              {link.label}
            </a>
          ))}
        </nav>

        <div className={styles.actions}>
          <Link href="/customer/sign-in" className={styles.signIn}>
            Sign in
          </Link>
          <RequestTowLink className={styles.navCta} />
          <button
            ref={menuButtonRef}
            type="button"
            className={styles.menuButton}
            aria-expanded={open}
            aria-controls="site-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((value) => !value)}
          >
            <HugeiconsIcon
              icon={open ? Cancel01Icon : Menu01Icon}
              size={20}
              strokeWidth={1.8}
              color="currentColor"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      <div id="site-menu" ref={menuRef} className={styles.menu} hidden={!open}>
        <nav aria-label="Menu" className={styles.menuLinks}>
          {sectionLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className={styles.menuLink}
              onClick={() => setOpen(false)}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className={styles.menuActions}>
          <RequestTowLink className={styles.menuCta} />
          <a
            href="/customer/sign-in"
            className={styles.menuAccountLink}
            onClick={() => setOpen(false)}
          >
            Sign in
          </a>
          <a
            href="/driver/sign-in"
            className={styles.menuAccountLink}
            onClick={() => setOpen(false)}
          >
            Driver sign in
          </a>
        </div>
      </div>
    </header>
  );
}

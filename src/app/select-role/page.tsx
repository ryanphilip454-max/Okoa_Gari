import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, Car01Icon, TruckIcon } from "@hugeicons/core-free-icons";
import { Card } from "@/components/Card";
import { PageContainer } from "@/components/PageContainer";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Choose your account | Okoa Gari",
};

export default function SelectRolePage() {
  return (
    <main className={styles.page}>
      <PageContainer>
        <div className={styles.content}>
          <header className={styles.header}>
            <Link href="/" className={styles.backLink}>
              Back to home
            </Link>
            <p className={styles.eyebrow}>Welcome to Okoa Gari</p>
            <h1>Choose your account</h1>
            <p className={styles.lead}>
              Sign in or create an account to continue.
            </p>
          </header>

          <div className={styles.grid}>
            <Card className={styles.roleCard}>
              <div className={styles.roleTop}>
                <span className={styles.iconWrap} aria-hidden="true">
                  <HugeiconsIcon
                    icon={Car01Icon}
                    size={24}
                    strokeWidth={1.8}
                    color="currentColor"
                  />
                </span>
                <div className={styles.roleText}>
                  <h2 className={styles.roleTitle}>I need a tow</h2>
                  <p className={styles.roleDescription}>
                    Request a tow truck, pay by M-Pesa and track your driver.
                  </p>
                </div>
              </div>

              <div className={styles.actions}>
                <Link href="/customer/sign-in" className={styles.primaryAction}>
                  <span className={styles.actionLabel}>Sign in</span>
                  <HugeiconsIcon
                    icon={ArrowRight01Icon}
                    size={16}
                    strokeWidth={2}
                    color="currentColor"
                    aria-hidden="true"
                  />
                </Link>
                <Link
                  href="/customer/sign-up"
                  className={styles.secondaryAction}
                >
                  Create account
                </Link>
              </div>
            </Card>

            <Card className={styles.roleCard}>
              <div className={styles.roleTop}>
                <span className={styles.iconWrap} aria-hidden="true">
                  <HugeiconsIcon
                    icon={TruckIcon}
                    size={24}
                    strokeWidth={1.8}
                    color="currentColor"
                  />
                </span>
                <div className={styles.roleText}>
                  <h2 className={styles.roleTitle}>I drive a tow truck</h2>
                  <p className={styles.roleDescription}>
                    Register your truck, accept jobs and manage your work.
                  </p>
                </div>
              </div>

              <div className={styles.actions}>
                <Link href="/driver/sign-in" className={styles.primaryAction}>
                  <span className={styles.actionLabel}>Sign in</span>
                  <HugeiconsIcon
                    icon={ArrowRight01Icon}
                    size={16}
                    strokeWidth={2}
                    color="currentColor"
                    aria-hidden="true"
                  />
                </Link>
                <Link href="/driver/sign-up" className={styles.secondaryAction}>
                  Create account
                </Link>
              </div>
            </Card>
          </div>
        </div>
      </PageContainer>
    </main>
  );
}

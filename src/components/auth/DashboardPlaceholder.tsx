import { Logout01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { PageContainer } from "@/components/PageContainer";
import { getRoleLabel, type UserRole } from "@/lib/auth/roles";
import { signOut } from "@/app/auth/actions";
import styles from "./DashboardPlaceholder.module.css";

type DashboardPlaceholderProps = {
  role: UserRole;
  loading?: boolean;
  name?: string;
  email?: string;
};

const copy: Record<
  UserRole,
  { description: string; cardTitle: string; cardBody: string }
> = {
  customer: {
    description:
      "Book a tow and track your driver from here once customer tools are available.",
    cardTitle: "Customer tools are coming next",
    cardBody:
      "Tow requests, live tracking and receipts will live on this page. Customer sign-in and role protection are ready now.",
  },
  driver: {
    description:
      "Review job requests and manage your availability from here once driver tools are available.",
    cardTitle: "Driver tools are coming next",
    cardBody:
      "Truck registration, job responses and payouts will live on this page. Driver sign-in and role protection are ready now.",
  },
};

export function DashboardPlaceholder({
  role,
  loading = false,
  name,
  email,
}: DashboardPlaceholderProps) {
  const roleLabel = getRoleLabel(role);
  const pageCopy = copy[role];
  const title = role === "customer" ? "Customer dashboard" : "Driver dashboard";
  const accountLabel = name && email ? `${name} (${email})` : (email ?? name);

  return (
    <main className={styles.page}>
      <PageContainer>
        <div className={styles.content}>
          <header className={styles.header}>
            <p className={styles.eyebrow}>{roleLabel}</p>
            <h1>{title}</h1>
            <p className={styles.lead}>{pageCopy.description}</p>
          </header>

          <Card>
            {loading ? (
              <p className={styles.loading} role="status">
                Loading your account…
              </p>
            ) : (
              <div className={styles.cardBody}>
                <h2>{pageCopy.cardTitle}</h2>
                <p>{pageCopy.cardBody}</p>
                {accountLabel ? (
                  <p className={styles.account}>
                    Signed in as <strong>{accountLabel}</strong>
                  </p>
                ) : null}
                <form action={signOut} className={styles.signOutForm}>
                  <Button
                    type="submit"
                    variant="secondary"
                    leadingIcon={Logout01Icon}
                  >
                    Sign out
                  </Button>
                </form>
              </div>
            )}
          </Card>
        </div>
      </PageContainer>
    </main>
  );
}

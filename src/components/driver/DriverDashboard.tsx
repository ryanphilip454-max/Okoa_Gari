import { Logout01Icon } from "@hugeicons/core-free-icons";
import { signOut } from "@/app/auth/actions";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { PageContainer } from "@/components/PageContainer";
import type { TruckSummary } from "@/lib/driver/trucks";
import { TruckPanel } from "./TruckPanel";
import { TruckRegistrationForm } from "./TruckRegistrationForm";
import styles from "./DriverDashboard.module.css";

type DriverDashboardProps = {
  name?: string;
  email?: string;
  truck: TruckSummary | null;
};

export function DriverDashboard({
  name,
  email,
  truck,
}: DriverDashboardProps) {
  const accountLabel = name && email ? `${name} (${email})` : (email ?? name);

  return (
    <main className={styles.page}>
      <PageContainer>
        <div className={styles.content}>
          <header className={styles.header}>
            <div className={styles.headerText}>
              <p className={styles.eyebrow}>Driver dashboard</p>
              <h1>{name ? `Hello, ${name}` : "Driver dashboard"}</h1>
              <p className={styles.lead}>
                {truck
                  ? "Manage your registered truck and availability."
                  : "Register your tow truck to start receiving requests."}
              </p>
            </div>
            <form action={signOut}>
              <Button
                type="submit"
                variant="secondary"
                leadingIcon={Logout01Icon}
              >
                Sign out
              </Button>
            </form>
          </header>

          <Card className={styles.card}>
            {truck ? <TruckPanel truck={truck} /> : <TruckRegistrationForm />}
          </Card>

          {accountLabel ? (
            <p className={styles.account}>
              Signed in as <strong>{accountLabel}</strong>
            </p>
          ) : null}
        </div>
      </PageContainer>
    </main>
  );
}

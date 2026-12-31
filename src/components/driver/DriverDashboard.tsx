"use client";

import { useState } from "react";
import { Logout01Icon } from "@hugeicons/core-free-icons";
import { signOut } from "@/app/auth/actions";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { PageContainer } from "@/components/PageContainer";
import { CUSTOMER_CONFIG } from "@/lib/customer/config";
import type { DriverJobHistoryItem } from "@/lib/driver/job-history";
import type { DriverJobState } from "@/lib/driver/jobs";
import type { TruckSummary } from "@/lib/driver/trucks";
import { DriverJobHistory } from "./DriverJobHistory";
import { DriverJobPanel } from "./DriverJobPanel";
import { TruckPanel } from "./TruckPanel";
import { TruckRegistrationForm } from "./TruckRegistrationForm";
import styles from "./DriverDashboard.module.css";

type DriverDashboardProps = {
  driverId: string;
  name?: string;
  email?: string;
  truck: TruckSummary | null;
  initialJobState: DriverJobState;
  initialJobHistory: DriverJobHistoryItem[];
  initialJobHistoryHasMore: boolean;
};

export function DriverDashboard({
  driverId,
  name,
  email,
  truck,
  initialJobState,
  initialJobHistory,
  initialJobHistoryHasMore,
}: DriverDashboardProps) {
  const [jobState, setJobState] = useState<DriverJobState>(initialJobState);
  const accountLabel = name && email ? `${name} (${email})` : (email ?? name);
  const hasActiveJob =
    jobState.job !== null &&
    (CUSTOMER_CONFIG.ACTIVE_JOB_STATUSES as readonly string[]).includes(
      jobState.job.status,
    );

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
                  ? "Respond to tow requests, update your job status and manage availability."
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

          {truck ? (
            <>
              <Card className={styles.card}>
                <DriverJobPanel
                  driverId={driverId}
                  truckId={truck.id}
                  state={jobState}
                  onStateChange={setJobState}
                />
                {!jobState.offer && !jobState.job ? (
                  <p className={styles.idle} role="status">
                    No active job right now. Keep this page open to receive new
                    requests.
                  </p>
                ) : null}
              </Card>

              <Card className={styles.card}>
                <TruckPanel truck={truck} hasActiveJob={hasActiveJob} />
              </Card>
            </>
          ) : (
            <Card className={styles.card}>
              <TruckRegistrationForm />
            </Card>
          )}

          <Card className={styles.card}>
            <DriverJobHistory
              initialJobs={initialJobHistory}
              initialHasMore={initialJobHistoryHasMore}
            />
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

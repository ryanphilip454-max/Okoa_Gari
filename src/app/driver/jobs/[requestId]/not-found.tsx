import Link from "next/link";
import { Card } from "@/components/Card";
import { PageContainer } from "@/components/PageContainer";
import { RoleNav } from "@/components/navigation/RoleNav";
import historyStyles from "@/components/payments/history.module.css";
import styles from "./page.module.css";

export default function DriverJobNotFound() {
  return (
    <RoleNav role="driver" active="home">
      <main className={historyStyles.page}>
        <PageContainer>
          <Card className={historyStyles.card}>
            <div className={styles.notFoundBox}>
              <p className={historyStyles.eyebrow}>Job history</p>
              <h1 className={historyStyles.title}>Job not found</h1>
              <p className={historyStyles.lead}>
                404 — We could not find this job on your truck. It may belong to
                another driver or the link may be incorrect.
              </p>
              <div className={historyStyles.actionsRow}>
                <Link href="/driver" className={historyStyles.primaryLink}>
                  Back to jobs
                </Link>
              </div>
            </div>
          </Card>
        </PageContainer>
      </main>
    </RoleNav>
  );
}

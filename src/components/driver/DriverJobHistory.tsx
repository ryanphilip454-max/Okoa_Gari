"use client";

import { useState } from "react";
import Link from "next/link";
import { loadDriverJobHistoryPage } from "@/app/driver/actions";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { kes } from "@/components/jobs/format";
import { formatPaymentDateTime } from "@/lib/payments/format";
import { formatReceiptNumber } from "@/lib/payments/history";
import type { DriverJobHistoryItem } from "@/lib/driver/job-history";
import styles from "./DriverJobHistory.module.css";

type DriverJobHistoryProps = {
  initialJobs: DriverJobHistoryItem[];
  initialHasMore: boolean;
};

export function DriverJobHistory({
  initialJobs,
  initialHasMore,
}: DriverJobHistoryProps) {
  const [jobs, setJobs] = useState<DriverJobHistoryItem[]>(initialJobs);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLoadMore() {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const result = await loadDriverJobHistoryPage({ offset: jobs.length });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setJobs((prev) => {
        const seen = new Set(prev.map((job) => job.requestId));
        const next = [...prev];
        for (const job of result.jobs) {
          if (!seen.has(job.requestId)) next.push(job);
        }
        return next;
      });
      setHasMore(result.hasMore);
    } catch {
      setError("We could not load more jobs. Please try again.");
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section
      className={styles.section}
      aria-labelledby="driver-job-history-heading"
    >
      <div className={styles.header}>
        <h2 id="driver-job-history-heading">Job history</h2>
        <p className={styles.lead}>
          Your delivered and completed jobs, newest first.
        </p>
      </div>

      {jobs.length === 0 ? (
        <div className={styles.emptyBox} role="status">
          <strong>No jobs in your job history yet</strong>
          <p>
            Your jobs with status delivered or completed will appear here once
            you finish a tow.
          </p>
        </div>
      ) : (
        <ul className={styles.list}>
          {jobs.map((job) => (
            <li key={job.requestId} className={styles.entry}>
              <div className={styles.entryTop}>
                <h3 className={styles.jobNumber}>
                  {formatReceiptNumber(job.receiptNo)}
                </h3>
                <Badge
                  status={job.balancePaid ? "payment-success" : "payment-pending"}
                >
                  {job.balancePaid ? "Paid" : "Balance due"}
                </Badge>
              </div>

              <dl className={styles.metaList}>
                <div className={styles.metaRow}>
                  <dt>Date</dt>
                  <dd>{formatPaymentDateTime(job.createdAt)}</dd>
                </div>
                <div className={styles.metaRow}>
                  <dt>Pickup</dt>
                  <dd>{job.pickupLabel}</dd>
                </div>
                <div className={styles.metaRow}>
                  <dt>Drop-off</dt>
                  <dd>{job.dropoffLabel}</dd>
                </div>
                <div className={styles.metaRow}>
                  <dt>Total</dt>
                  <dd>{kes(job.totalAmount)}</dd>
                </div>
              </dl>

              <div className={styles.entryActions}>
                <Link
                  href={`/driver/jobs/${job.requestId}`}
                  className={styles.viewDetailsLink}
                >
                  View details
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      {jobs.length > 0 ? (
        <div className={styles.loadMoreBox}>
          <Button
            type="button"
            variant="secondary"
            loading={loadingMore}
            loadingText="Loading more jobs"
            disabled={!hasMore}
            onClick={() => void handleLoadMore()}
          >
            Load more
          </Button>
          {!hasMore ? (
            <p className={styles.mutedNote} role="status">
              All your delivered and completed jobs are shown.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

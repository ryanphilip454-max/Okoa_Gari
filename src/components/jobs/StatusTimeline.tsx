import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon, Clock01Icon } from "@hugeicons/core-free-icons";
import styles from "./StatusTimeline.module.css";

export const JOB_TIMELINE_STEPS = [
  { status: "accepted", label: "Deposit paid" },
  { status: "on_the_way", label: "On the way" },
  { status: "arrived", label: "Arrived at pickup" },
  { status: "towing", label: "Towing" },
  { status: "delivered", label: "Delivered" },
] as const;

type StatusTimelineProps = {
  currentStatus: string;
};

export function StatusTimeline({ currentStatus }: StatusTimelineProps) {
  const currentIndex = JOB_TIMELINE_STEPS.findIndex(
    (step) => step.status === currentStatus,
  );

  return (
    <ol className={styles.timeline} aria-label="Job progress">
      {JOB_TIMELINE_STEPS.map((step, index) => {
        const done = currentIndex > index || currentStatus === "delivered";
        const active = currentIndex === index;
        const stateClass = done
          ? styles.done
          : active
            ? styles.active
            : styles.upcoming;

        return (
          <li
            key={step.status}
            className={`${styles.step} ${stateClass}`}
            aria-current={active ? "step" : undefined}
          >
            <span className={styles.icon} aria-hidden="true">
              <HugeiconsIcon
                icon={done ? CheckmarkCircle02Icon : Clock01Icon}
                size={18}
                strokeWidth={2}
              />
            </span>
            <span className={styles.label}>{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

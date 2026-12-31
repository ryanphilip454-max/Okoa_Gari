import type { HTMLAttributes, ReactNode } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Cancel01Icon,
  CheckmarkBadge01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  MapPinIcon,
  Road01Icon,
  Search01Icon,
  TruckDeliveryIcon,
} from "@hugeicons/core-free-icons";
import styles from "./Badge.module.css";

export type BadgeStatus =
  | "searching"
  | "awaiting-deposit"
  | "accepted"
  | "on-the-way"
  | "arrived"
  | "towing"
  | "delivered"
  | "completed"
  | "cancelled"
  | "awaiting-approval"
  | "approved"
  | "payment-pending"
  | "payment-success"
  | "payment-failed";

type BadgeConfig = {
  label: string;
  icon: IconSvgElement;
  className: string;
};

const BADGE_CONFIG: Record<BadgeStatus, BadgeConfig> = {
  searching: {
    label: "Searching",
    icon: Search01Icon,
    className: styles.searching,
  },
  "awaiting-deposit": {
    label: "Waiting for deposit",
    icon: Clock01Icon,
    className: styles.searching,
  },
  accepted: {
    label: "Accepted",
    icon: CheckmarkCircle02Icon,
    className: styles.accepted,
  },
  "on-the-way": {
    label: "On the way",
    icon: TruckDeliveryIcon,
    className: styles.onTheWay,
  },
  arrived: {
    label: "Arrived",
    icon: MapPinIcon,
    className: styles.onTheWay,
  },
  towing: {
    label: "Towing",
    icon: Road01Icon,
    className: styles.onTheWay,
  },
  delivered: {
    label: "Delivered",
    icon: CheckmarkCircle02Icon,
    className: styles.completed,
  },
  completed: {
    label: "Completed",
    icon: CheckmarkBadge01Icon,
    className: styles.completed,
  },
  cancelled: {
    label: "Cancelled",
    icon: Cancel01Icon,
    className: styles.cancelled,
  },
  "awaiting-approval": {
    label: "Awaiting approval",
    icon: Clock01Icon,
    className: styles.searching,
  },
  approved: {
    label: "Approved",
    icon: CheckmarkCircle02Icon,
    className: styles.completed,
  },
  "payment-pending": {
    label: "Pending",
    icon: Clock01Icon,
    className: styles.searching,
  },
  "payment-success": {
    label: "Paid",
    icon: CheckmarkCircle02Icon,
    className: styles.completed,
  },
  "payment-failed": {
    label: "Failed",
    icon: Cancel01Icon,
    className: styles.cancelled,
  },
};

export type BadgeProps = Omit<HTMLAttributes<HTMLSpanElement>, "children"> & {
  status: BadgeStatus;
  children?: ReactNode;
  showIcon?: boolean;
};

export function Badge({
  status,
  children,
  showIcon = true,
  className,
  ...rest
}: BadgeProps) {
  const config = BADGE_CONFIG[status];
  const classes = [styles.badge, config.className, className]
    .filter(Boolean)
    .join(" ");

  return (
    <span {...rest} className={classes}>
      {showIcon ? (
        <HugeiconsIcon
          icon={config.icon}
          size={14}
          strokeWidth={2}
          className={styles.icon}
          aria-hidden="true"
        />
      ) : null}
      <span>{children ?? config.label}</span>
    </span>
  );
}

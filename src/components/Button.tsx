import type { ButtonHTMLAttributes } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { Loading03Icon } from "@hugeicons/core-free-icons";
import styles from "./Button.module.css";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  fullWidth?: boolean;
  loading?: boolean;
  loadingText?: string;
  leadingIcon?: IconSvgElement;
  trailingIcon?: IconSvgElement;
};

export function Button({
  variant = "primary",
  fullWidth = false,
  loading = false,
  loadingText,
  leadingIcon,
  trailingIcon,
  className,
  children,
  disabled,
  type = "button",
  onClick,
  ...rest
}: ButtonProps) {
  const hasLabel = children !== undefined && children !== null;

  const classes = [
    styles.button,
    styles[variant],
    fullWidth ? styles.fullWidth : "",
    loading ? styles.loading : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      {...rest}
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onClick={loading ? undefined : onClick}
    >
      <span className={styles.content}>
        {leadingIcon ? (
          <HugeiconsIcon
            icon={leadingIcon}
            size={18}
            strokeWidth={2}
            color="currentColor"
            className={styles.icon}
            aria-hidden="true"
          />
        ) : null}
        {hasLabel ? <span className={styles.label}>{children}</span> : null}
        {trailingIcon ? (
          <HugeiconsIcon
            icon={trailingIcon}
            size={18}
            strokeWidth={2}
            color="currentColor"
            className={styles.icon}
            aria-hidden="true"
          />
        ) : null}
      </span>
      {loading ? (
        <span className={styles.loadingIndicator} aria-hidden="true">
          <HugeiconsIcon
            icon={Loading03Icon}
            size={18}
            strokeWidth={2}
            color="currentColor"
            className={styles.spinner}
            aria-hidden="true"
          />
        </span>
      ) : null}
      {loading && loadingText ? (
        <span className={styles.srOnly} role="status">
          {loadingText}
        </span>
      ) : null}
    </button>
  );
}

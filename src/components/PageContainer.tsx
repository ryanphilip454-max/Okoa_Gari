import type { HTMLAttributes } from "react";
import styles from "./PageContainer.module.css";

export type PageContainerProps = HTMLAttributes<HTMLDivElement>;

export function PageContainer({
  className,
  ...rest
}: PageContainerProps) {
  const classes = [styles.container, className].filter(Boolean).join(" ");

  return <div {...rest} className={classes} />;
}

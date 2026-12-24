import Image from "next/image";
import styles from "./Photo.module.css";

type PhotoProps = {
  src: string;
  alt: string;
  available: boolean;
  priority?: boolean;
  sizes?: string;
  className?: string;
};

export function Photo({
  src,
  alt,
  available,
  priority = false,
  sizes = "100vw",
  className,
}: PhotoProps) {
  const classes = [styles.photo, className].filter(Boolean).join(" ");

  if (!available) {
    return (
      <div className={`${classes} ${styles.placeholder}`} aria-hidden="true">
        <span className={styles.placeholderMark} />
      </div>
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      className={classes}
    />
  );
}

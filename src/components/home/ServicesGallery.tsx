"use client";

import { useState } from "react";
import { Photo } from "@/components/home/Photo";
import styles from "./ServicesGallery.module.css";

export type ServiceItem = {
  id: string;
  number: string;
  title: string;
  description: string;
  image: string;
  alt: string;
  available: boolean;
  positionClass: string;
};

const wideSizes =
  "(max-width: 767px) calc(100vw - 40px), (max-width: 1023px) 55vw, 36vw";
const narrowSizes =
  "(max-width: 767px) calc(100vw - 40px), (max-width: 1023px) 16vw, 13vw";

export function ServicesGallery({ items }: { items: ServiceItem[] }) {
  const [active, setActive] = useState(0);

  return (
    <div className={styles.layout}>
      <div className={styles.indexColumn}>
        <p className={styles.indexKey}>
          <span>Index / 03 services</span>
          <span className={styles.indexLine} aria-hidden="true" />
        </p>
        <ol role="list" className={styles.indexList}>
          {items.map((item, index) => (
            <li key={item.id}>
              <button
                type="button"
                className={`${styles.indexButton} ${
                  index === active ? styles.indexButtonActive : ""
                }`}
                aria-pressed={index === active}
                onFocus={() => setActive(index)}
                onClick={() => setActive(index)}
              >
                <span className={styles.indexNumber}>{item.number}</span>
                <span className={styles.indexTitle}>{item.title}</span>
                <span className={styles.indexMarker} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
        <p className={styles.indexNote}>Different problems. One simple request.</p>
      </div>

      <div className={styles.panels}>
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className={`${styles.panel} ${
              index === active ? styles.panelActive : ""
            }`}
            aria-pressed={index === active}
            aria-label={`Show ${item.title}`}
            onFocus={() => setActive(index)}
            onClick={() => setActive(index)}
          >
            <Photo
              src={item.image}
              alt={item.alt}
              available={item.available}
              sizes={index === active ? wideSizes : narrowSizes}
              className={`${styles.panelPhoto} ${styles[item.positionClass]}`}
            />
            <span className={styles.panelShade} aria-hidden="true" />
            <span className={styles.panelCaption}>
              <span className={styles.panelNumber}>{item.number}</span>
              <span className={styles.panelTitle}>{item.title}</span>
              <span className={styles.panelDescription}>{item.description}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

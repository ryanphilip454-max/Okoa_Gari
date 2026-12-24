import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import buttonStyles from "@/components/Button.module.css";
import { FlatbedTruckDrawing } from "@/components/home/FlatbedTruckDrawing";
import { Photo } from "@/components/home/Photo";
import { ServicesGallery, type ServiceItem } from "@/components/home/ServicesGallery";
import { SiteNav } from "@/components/home/SiteNav";
import { hasPublicImage } from "@/lib/images";
import styles from "./page.module.css";

const services: Omit<ServiceItem, "available" | "positionClass">[] = [
  {
    id: "flatbed",
    number: "01",
    title: "Flatbed tow",
    description:
      "The whole car rides on the truck. Suits accident damage or wheels that cannot roll.",
    image: "/images/flatbed.webp",
    alt: "Hatchback strapped to a flatbed truck",
  },
  {
    id: "hook",
    number: "02",
    title: "Hook tow",
    description:
      "One end is lifted and towed. A lower-cost option for simple breakdowns.",
    image: "/images/hook.webp",
    alt: "Car wheel lifted by a tow truck",
  },
  {
    id: "roadside",
    number: "03",
    title: "Roadside pickup",
    description:
      "Share your location and destination, and the driver comes to you.",
    image: "/images/roadside.webp",
    alt: "Driver checking the engine of a broken-down car",
  },
];

const servicePositions = [
  "flatbedPhoto",
  "hookPhoto",
  "roadsidePhoto",
] as const;

const steps = [
  {
    number: "01",
    title: "Request",
    text: "Describe the problem, set pickup and destination.",
  },
  {
    number: "02",
    title: "Choose",
    text: "Pick an available truck and see the quote. The driver accepts.",
  },
  {
    number: "03",
    title: "Pay deposit",
    text: "Pay a 30% deposit by M-Pesa.",
  },
  {
    number: "04",
    title: "Delivered",
    text: "Follow the driver while the app is open, pay the balance and get a receipt.",
  },
];

const footerSectionLinks = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#services", label: "Services" },
  { href: "#pricing", label: "Pricing" },
  { href: "#drivers", label: "For drivers" },
];

function ArrowSquare() {
  return (
    <span className={styles.arrowSquare} aria-hidden="true">
      <HugeiconsIcon
        icon={ArrowRight01Icon}
        size={16}
        strokeWidth={2}
        color="currentColor"
      />
    </span>
  );
}

export default function Home() {
  const serviceItems = services.map((item, index) => ({
    ...item,
    available: hasPublicImage(item.image.replace(/^\//, "")),
    positionClass: servicePositions[index],
  }));

  return (
    <div className={styles.home}>
      <a href="#main" className={styles.skipLink}>
        Skip to content
      </a>

      <SiteNav />

      <main id="main">
        {/* 1. Hero */}
        <section aria-label="Introduction" className={styles.heroWrap}>
          <div className={styles.heroFrame}>
            <div className={styles.heroMedia}>
              <Photo
                src="/images/hero.webp"
                alt="SUV loaded on a flatbed tow truck"
                available={hasPublicImage("images/hero.webp")}
                priority
                sizes="calc(100vw - 24px)"
                className={styles.heroPhoto}
              />
              <div className={styles.heroShade} aria-hidden="true" />
            </div>

            <aside aria-label="Example tow route" className={styles.exampleCard}>
              <p className={styles.exampleTitle}>Example tow</p>
              <div className={styles.exampleRoute} aria-hidden="true">
                <div className={styles.exampleTrack}>
                  <span className={styles.examplePoint} />
                  <span className={styles.examplePoint} />
                  <span className={styles.examplePoint} />
                </div>
                <div className={styles.examplePlaces}>
                  <span>Westlands</span>
                  <span>Karen</span>
                </div>
              </div>
            </aside>

            <div className={styles.heroBottom}>
              <div className={styles.heroCopy}>
                <p className={styles.chip}>
                  <span className={styles.chipSquare} aria-hidden="true" />
                  <span>Towing in Nairobi</span>
                </p>
                <h1 className={`${styles.heroHeading} ${styles.darkHeading}`}>
                  <span className={styles.headingLine}>Stuck on the road?</span>
                  <span className={`${styles.headingLine} ${styles.headingMuted}`}>
                    Help is a few taps away.
                  </span>
                </h1>
              </div>

              <div className={styles.heroSide}>
                <p className={styles.heroLead}>
                  Find an available tow truck near you, see the price before you
                  book and pay by M-Pesa.
                </p>
                <div className={styles.heroCtas}>
                  <Link
                    href="/customer"
                    className={`${buttonStyles.button} ${buttonStyles.primary} ${styles.heroPrimary}`}
                  >
                    <span className={buttonStyles.content}>
                      <ArrowSquare />
                      <span className={buttonStyles.label}>Request a tow</span>
                    </span>
                  </Link>
                  <a
                    href="#how-it-works"
                    className={`${buttonStyles.button} ${styles.heroOutline}`}
                  >
                    <span className={buttonStyles.content}>
                      <span className={buttonStyles.label}>How it works</span>
                    </span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Services */}
        <section
          id="services"
          aria-labelledby="services-heading"
          className={styles.section}
        >
          <div className={styles.container}>
            <p className={styles.eyebrow}>
              <span>02 / What we tow</span>
              <span className={styles.eyebrowLine} aria-hidden="true" />
            </p>
            <h2
              id="services-heading"
              className={`${styles.heading} ${styles.sectionHeading}`}
            >
              <span className={styles.headingLine}>The right truck</span>
              <span className={`${styles.headingLine} ${styles.headingMuted}`}>
                for your breakdown.
              </span>
            </h2>

            <ServicesGallery items={serviceItems} />
          </div>
        </section>

        {/* 3. How it works */}
        <section
          id="how-it-works"
          aria-labelledby="how-it-works-heading"
          className={`${styles.section} ${styles.sectionNavy} ${styles.darkSection}`}
        >
          <div className={styles.container}>
            <p className={`${styles.eyebrow} ${styles.eyebrowDark}`}>
              <span>03 / How it works</span>
              <span className={styles.eyebrowLineDark} aria-hidden="true" />
            </p>
            <h2
              id="how-it-works-heading"
              className={`${styles.heading} ${styles.sectionHeading} ${styles.darkHeading}`}
            >
              <span className={styles.headingLine}>From breakdown</span>
              <span className={`${styles.headingLine} ${styles.headingMuted}`}>
                to drop-off.
              </span>
            </h2>

            <div className={styles.drawingFrame}>
              <FlatbedTruckDrawing />
            </div>

            <ol role="list" className={styles.steps}>
              {steps.map((step) => (
                <li key={step.number} className={styles.step}>
                  <span className={styles.stepNumber}>{step.number}</span>
                  <h3 className={styles.stepTitle}>{step.title}</h3>
                  <p className={styles.stepText}>{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 4. Pricing */}
        <section
          id="pricing"
          aria-labelledby="pricing-heading"
          className={styles.section}
        >
          <div className={styles.container}>
            <p className={styles.eyebrow}>
              <span>04 / Pricing</span>
              <span className={styles.eyebrowLine} aria-hidden="true" />
            </p>
            <h2
              id="pricing-heading"
              className={`${styles.heading} ${styles.sectionHeading}`}
            >
              <span className={styles.headingLine}>Know the price</span>
              <span className={`${styles.headingLine} ${styles.headingMuted}`}>
                before you book.
              </span>
            </h2>

            <div className={styles.pricingGrid}>
              <article className={styles.priceCard}>
                <p className={styles.priceLabel}>Flatbed</p>
                <p className={styles.priceAmount}>KSh 4,000</p>
                <p className={styles.priceDetail}>for the first 5 km</p>
                <p className={styles.priceDetail}>Then KSh 150 per km</p>
              </article>
              <article className={styles.priceCard}>
                <p className={styles.priceLabel}>Hook</p>
                <p className={styles.priceAmount}>KSh 2,500</p>
                <p className={styles.priceDetail}>for the first 5 km</p>
                <p className={styles.priceDetail}>Then KSh 120 per km</p>
              </article>
            </div>
            <p className={styles.priceNote}>
              Distance is by road from pickup to destination. The deposit is 30%
              of the total.
            </p>
          </div>
        </section>

        {/* 5. For drivers */}
        <section
          id="drivers"
          aria-labelledby="drivers-heading"
          className={styles.section}
        >
          <div className={styles.container}>
            <p className={styles.eyebrow}>
              <span>05 / For drivers</span>
              <span className={styles.eyebrowLine} aria-hidden="true" />
            </p>

            <div className={styles.driversGrid}>
              <div className={styles.driversPhoto}>
                <Photo
                  src="/images/driver.webp"
                  alt="Tow truck carrying a blue car"
                  available={hasPublicImage("images/driver.webp")}
                  sizes="(max-width: 767px) calc(100vw - 40px), (max-width: 1279px) 45vw, 580px"
                  className={styles.driverPhoto}
                />
              </div>
              <div className={styles.driversCopy}>
                <h2
                  id="drivers-heading"
                  className={`${styles.heading} ${styles.driversHeading}`}
                >
                  <span className={styles.headingLine}>Drive a tow truck?</span>
                  <span className={`${styles.headingLine} ${styles.headingMuted}`}>
                    Get requests near you.
                  </span>
                </h2>
                <p className={styles.driversText}>
                  Register your truck, wait for approval, then accept or reject
                  jobs.
                </p>
                <div className={styles.driversCtas}>
                  <Link
                    href="/driver/sign-up"
                    className={`${buttonStyles.button} ${buttonStyles.primary} ${styles.heroPrimary}`}
                  >
                    <span className={buttonStyles.content}>
                      <span className={buttonStyles.label}>Join as a driver</span>
                      <HugeiconsIcon
                        icon={ArrowRight01Icon}
                        size={16}
                        strokeWidth={2}
                        color="currentColor"
                        className={buttonStyles.icon}
                        aria-hidden="true"
                      />
                    </span>
                  </Link>
                  <Link
                    href="/driver/sign-in"
                    className={`${buttonStyles.button} ${buttonStyles.secondary}`}
                  >
                    <span className={buttonStyles.content}>
                      <span className={buttonStyles.label}>Driver sign in</span>
                    </span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 6. Closing call and footer */}
      <footer className={`${styles.footer} ${styles.darkSection}`}>
        <div className={styles.container}>
          <div className={styles.footerCta}>
            <p className={styles.footerCtaHeading}>Broken down now?</p>
            <Link
              href="/customer"
              className={`${buttonStyles.button} ${buttonStyles.primary} ${styles.heroPrimary}`}
            >
              <span className={buttonStyles.content}>
                <ArrowSquare />
                <span className={buttonStyles.label}>Request a tow</span>
              </span>
            </Link>
          </div>

          <div className={styles.footerLinks}>
            <nav aria-labelledby="footer-sections-heading">
              <h2 id="footer-sections-heading" className={styles.footerColumnTitle}>
                Sections
              </h2>
              <ul role="list" className={styles.footerList}>
                {footerSectionLinks.map((link) => (
                  <li key={link.href}>
                    <a href={link.href}>{link.label}</a>
                  </li>
                ))}
              </ul>
            </nav>

            <nav aria-labelledby="footer-accounts-heading">
              <h2 id="footer-accounts-heading" className={styles.footerColumnTitle}>
                Accounts
              </h2>
              <ul role="list" className={styles.footerList}>
                <li>
                  <Link href="/customer/sign-in">Customer sign in</Link>
                </li>
                <li>
                  <Link href="/driver/sign-in">Driver sign in</Link>
                </li>
              </ul>
            </nav>

            <div>
              <h2 className={styles.footerColumnTitle}>Project</h2>
              <p className={styles.footerNote}>Final-year project</p>
            </div>
          </div>

          <p className={styles.footerWordmark} aria-hidden="true">
            okoa gari
          </p>
        </div>
      </footer>
    </div>
  );
}

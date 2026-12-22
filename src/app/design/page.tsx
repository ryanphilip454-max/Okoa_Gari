import { HugeiconsIcon } from "@hugeicons/react";
import {
  AlertCircleIcon,
  ArrowRight01Icon,
  Cancel01Icon,
  Car01Icon,
  ClipboardIcon,
  Clock01Icon,
  Home01Icon,
  Route01Icon,
  Search01Icon,
  Settings01Icon,
  UserCircleIcon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/Badge";
import { BottomNav } from "@/components/BottomNav";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Input } from "@/components/Input";
import { PageContainer } from "@/components/PageContainer";
import { Sidebar } from "@/components/Sidebar";
import type { NavItem } from "@/components/nav";
import styles from "./page.module.css";

const bottomNavItems: [NavItem, NavItem, NavItem, NavItem] = [
  { id: "home", label: "Home", icon: Home01Icon, href: "#home" },
  {
    id: "trips",
    label: "Trips",
    icon: Route01Icon,
    href: "#trips",
    active: true,
  },
  { id: "wallet", label: "Wallet", icon: Wallet01Icon, href: "#wallet" },
  {
    id: "profile",
    label: "Profile",
    icon: UserCircleIcon,
    href: "#profile",
  },
];

const sidebarItems: NavItem[] = [
  { id: "overview", label: "Overview", icon: Home01Icon, href: "#overview" },
  {
    id: "requests",
    label: "Requests",
    icon: ClipboardIcon,
    href: "#requests",
  },
  { id: "trips", label: "Trips", icon: Route01Icon, href: "#trips", active: true },
  { id: "wallet", label: "Wallet", icon: Wallet01Icon, href: "#wallet" },
  {
    id: "profile",
    label: "Profile",
    icon: UserCircleIcon,
    href: "#profile",
  },
  {
    id: "settings",
    label: "Settings",
    icon: Settings01Icon,
    href: "#settings",
  },
];

export default function DesignPage() {
  return (
    <main>
      <PageContainer className={styles.page}>
        <header className={styles.header}>
          <p className={styles.eyebrow}>Design system · Temporary preview</p>
          <h1>Okoa Gari foundations</h1>
          <p className={styles.lead}>
            Calm, clear and thumb-friendly building blocks for customers and tow
            drivers. Every component on this page is a shared primitive ready
            for the product screens.
          </p>
        </header>

        <div className={styles.sections}>
          <section className={styles.section} aria-labelledby="colours-heading">
            <div className={styles.sectionHeader}>
              <h2 id="colours-heading">Colour tokens</h2>
              <p>
                Navy carries text and headers, orange is reserved for primary
                actions, and white surfaces sit on an off-white canvas.
              </p>
            </div>
            <Card>
              <ul className={styles.swatches}>
                <li className={styles.swatchItem}>
                  <span className={`${styles.swatch} ${styles.swatchNavy}`} />
                  <span className={styles.swatchName}>Navy</span>
                  <code className={styles.token}>#0B1F3A</code>
                </li>
                <li className={styles.swatchItem}>
                  <span className={`${styles.swatch} ${styles.swatchOrange}`} />
                  <span className={styles.swatchName}>Orange</span>
                  <code className={styles.token}>#FF6B1A</code>
                </li>
                <li className={styles.swatchItem}>
                  <span
                    className={`${styles.swatch} ${styles.swatchBackground}`}
                  />
                  <span className={styles.swatchName}>Background</span>
                  <code className={styles.token}>#F7F8FA</code>
                </li>
                <li className={styles.swatchItem}>
                  <span className={`${styles.swatch} ${styles.swatchSurface}`} />
                  <span className={styles.swatchName}>Surface</span>
                  <code className={styles.token}>#FFFFFF</code>
                </li>
                <li className={styles.swatchItem}>
                  <span className={`${styles.swatch} ${styles.swatchSuccess}`} />
                  <span className={styles.swatchName}>Success</span>
                  <code className={styles.token}>#15803D</code>
                </li>
                <li className={styles.swatchItem}>
                  <span className={`${styles.swatch} ${styles.swatchDanger}`} />
                  <span className={styles.swatchName}>Danger</span>
                  <code className={styles.token}>#B91C1C</code>
                </li>
                <li className={styles.swatchItem}>
                  <span
                    className={`${styles.swatch} ${styles.swatchSecondary}`}
                  />
                  <span className={styles.swatchName}>Text secondary</span>
                  <code className={styles.token}>#4A5568</code>
                </li>
                <li className={styles.swatchItem}>
                  <span className={`${styles.swatch} ${styles.swatchBorder}`} />
                  <span className={styles.swatchName}>Border strong</span>
                  <code className={styles.token}>#8A94A6</code>
                </li>
              </ul>
            </Card>
          </section>

          <section className={styles.section} aria-labelledby="type-heading">
            <div className={styles.sectionHeader}>
              <h2 id="type-heading">Typography</h2>
              <p>
                Plus Jakarta Sans is loaded with next/font and swap display
                behaviour. Sizes and weights come from the token scale.
              </p>
            </div>
            <Card className={styles.typeCard}>
              <p className={styles.typeDisplay}>Plus Jakarta Sans</p>
              <p className={styles.typeBody}>
                Clear body copy at 16px with relaxed line height keeps
                instructions easy to read on a phone in a stressful moment.
              </p>
              <p className={styles.typeSmall}>
                Supporting text and field hints use the small scale token.
              </p>
              <p className={styles.typeLabel}>Field label · semibold</p>
            </Card>
          </section>

          <section className={styles.section} aria-labelledby="buttons-heading">
            <div className={styles.sectionHeader}>
              <h2 id="buttons-heading">Buttons</h2>
              <p>
                Every variant is exactly 42px high with a 14px, regular-weight
                label and a navy focus ring. Each variant is shown with no icon,
                a leading icon, a trailing icon and both. Icons are 18px with
                an 8px gap from the label.
              </p>
            </div>
            <Card>
              <div className={styles.buttonGroups}>
                <div className={styles.buttonGroup}>
                  <h3>Primary</h3>
                  <div className={styles.buttonGrid}>
                    <Button>Request a tow</Button>
                    <Button leadingIcon={Search01Icon}>Request a tow</Button>
                    <Button trailingIcon={ArrowRight01Icon}>
                      Request a tow
                    </Button>
                    <Button
                      leadingIcon={Search01Icon}
                      trailingIcon={ArrowRight01Icon}
                    >
                      Request a tow
                    </Button>
                  </div>
                </div>

                <div className={styles.buttonGroup}>
                  <h3>Secondary</h3>
                  <div className={styles.buttonGrid}>
                    <Button variant="secondary">View details</Button>
                    <Button variant="secondary" leadingIcon={ClipboardIcon}>
                      View details
                    </Button>
                    <Button
                      variant="secondary"
                      trailingIcon={ArrowRight01Icon}
                    >
                      View details
                    </Button>
                    <Button
                      variant="secondary"
                      leadingIcon={ClipboardIcon}
                      trailingIcon={ArrowRight01Icon}
                    >
                      View details
                    </Button>
                  </div>
                </div>

                <div className={styles.buttonGroup}>
                  <h3>Danger</h3>
                  <div className={styles.buttonGrid}>
                    <Button variant="danger">Cancel request</Button>
                    <Button variant="danger" leadingIcon={AlertCircleIcon}>
                      Cancel request
                    </Button>
                    <Button variant="danger" trailingIcon={Cancel01Icon}>
                      Cancel request
                    </Button>
                    <Button
                      variant="danger"
                      leadingIcon={AlertCircleIcon}
                      trailingIcon={Cancel01Icon}
                    >
                      Cancel request
                    </Button>
                  </div>
                </div>

                <div className={styles.buttonGroup}>
                  <h3>Ghost</h3>
                  <div className={styles.buttonGrid}>
                    <Button variant="ghost">Maybe later</Button>
                    <Button variant="ghost" leadingIcon={Clock01Icon}>
                      Maybe later
                    </Button>
                    <Button variant="ghost" trailingIcon={ArrowRight01Icon}>
                      Maybe later
                    </Button>
                    <Button
                      variant="ghost"
                      leadingIcon={Clock01Icon}
                      trailingIcon={ArrowRight01Icon}
                    >
                      Maybe later
                    </Button>
                  </div>
                </div>

                <div className={styles.buttonGroup}>
                  <h3>Loading</h3>
                  <div className={styles.buttonGrid}>
                    <Button loading>Request a tow</Button>
                    <Button variant="secondary" loading>
                      View details
                    </Button>
                    <Button
                      variant="danger"
                      loading
                      loadingText="Cancelling request"
                    >
                      Cancel request
                    </Button>
                    <Button variant="ghost" loading>
                      Maybe later
                    </Button>
                  </div>
                </div>

                <div className={styles.buttonGroup}>
                  <h3>Disabled</h3>
                  <div className={styles.buttonGrid}>
                    <Button disabled>Request a tow</Button>
                    <Button variant="secondary" disabled>
                      View details
                    </Button>
                    <Button variant="danger" disabled>
                      Cancel request
                    </Button>
                    <Button variant="ghost" disabled>
                      Maybe later
                    </Button>
                  </div>
                </div>

                <div className={styles.buttonGroup}>
                  <h3>Full width</h3>
                  <div className={styles.fullWidthDemo}>
                    <Button fullWidth leadingIcon={Search01Icon}>
                      Continue
                    </Button>
                    <Button
                      variant="secondary"
                      fullWidth
                      trailingIcon={ArrowRight01Icon}
                    >
                      Back
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          </section>

          <section className={styles.section} aria-labelledby="inputs-heading">
            <div className={styles.sectionHeader}>
              <h2 id="inputs-heading">Inputs</h2>
              <p>
                Labels are always visible. Hints and errors are linked to the
                input with aria-describedby, and errors also set aria-invalid.
              </p>
            </div>
            <Card>
              <div className={styles.inputGrid}>
                <Input
                  label="Full name"
                  name="fullName"
                  autoComplete="name"
                  placeholder="e.g. Amina Wanjiku"
                />
                <Input
                  label="Phone number"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="0712 345 678"
                  hint="We will only call about this tow."
                  required
                />
                <Input
                  label="Pickup location"
                  name="pickup"
                  placeholder="e.g. Thika Road, Nairobi"
                  error="Enter a pickup location so the driver can find you."
                />
                <Input
                  label="Vehicle registration"
                  name="registration"
                  placeholder="KDA 123A"
                  defaultValue="KDA 123A"
                  disabled
                />
              </div>
            </Card>
          </section>

          <section className={styles.section} aria-labelledby="badges-heading">
            <div className={styles.sectionHeader}>
              <h2 id="badges-heading">Badges</h2>
              <p>
                Status badges pair an icon with a text label so colour is never
                the only signal. Only badges use the 999px radius token.
              </p>
            </div>
            <Card>
              <div className={styles.row}>
                <Badge status="searching" />
                <Badge status="accepted" />
                <Badge status="on-the-way" />
                <Badge status="completed" />
                <Badge status="cancelled" />
              </div>
            </Card>
          </section>

          <section className={styles.section} aria-labelledby="cards-heading">
            <div className={styles.sectionHeader}>
              <h2 id="cards-heading">Cards</h2>
              <p>
                White surfaces with a 20px radius, soft shadow and generous
                padding group request details without visual noise.
              </p>
            </div>
            <Card>
              <div className={styles.cardDemo}>
                <div className={styles.cardDemoHeader}>
                  <div>
                    <h3>Toyota Corolla · KDA 123A</h3>
                    <p className={styles.muted}>Thika Road, Nairobi</p>
                  </div>
                  <Badge status="on-the-way" />
                </div>
                <p>
                  Godfrey is 4 minutes away in a flatbed truck. Keep your
                  hazards on and stay clear of traffic.
                </p>
              </div>
            </Card>
          </section>

          <section className={styles.section} aria-labelledby="nav-heading">
            <div className={styles.sectionHeader}>
              <h2 id="nav-heading">Navigation</h2>
              <p>
                BottomNav docks to the bottom on screens below 1024px and
                Sidebar docks to the left from 1024px. Both are rendered inline
                here so every component is visible at any viewport.
              </p>
            </div>
            <div className={styles.navPreviews}>
              <div className={`${styles.previewBlock} ${styles.bottomPreview}`}>
                <h3>BottomNav · mobile</h3>
                <div className={styles.navFrame}>
                  <BottomNav
                    items={bottomNavItems}
                    inline
                    aria-label="Bottom navigation preview"
                  />
                </div>
              </div>
              <div className={`${styles.previewBlock} ${styles.sidebarPreview}`}>
                <h3>Sidebar · desktop</h3>
                <div className={styles.sidebarFrame}>
                  <Sidebar
                    inline
                    items={sidebarItems}
                    aria-label="Sidebar navigation preview"
                    brand={
                      <span className={styles.brand}>
                        <span className={styles.brandMark}>
                          <HugeiconsIcon
                            icon={Car01Icon}
                            size={20}
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        </span>
                        <span>Okoa Gari</span>
                      </span>
                    }
                    footer={<span>Design preview · v1.0</span>}
                  />
                </div>
              </div>
            </div>
          </section>
        </div>
      </PageContainer>
    </main>
  );
}

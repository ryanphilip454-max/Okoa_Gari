# Okoa Gari

A web-based tow truck booking system that connects a stranded motorist in Nairobi to a nearby tow truck driver. Final-year project; a working system is due by **28 February 2027**.

## Roles
There are two roles. There is no operator or admin interface.

| Role | Can do |
|---|---|
| Customer | Sign up, request a tow, choose a truck, pay, track the driver, view payments and receipts |
| Driver | Sign up, register one truck, set availability, accept or reject jobs, update job status, view payments for their jobs |

The project owner approves new trucks in the Supabase dashboard. The fleet limit is 5 trucks.

## Booking flow
1. The customer signs in and enters vehicle details and the problem.
2. The customer sets pickup and drop-off and picks a truck type (flatbed or hook).
3. The app lists available trucks, nearest first, with a quote.
4. The customer chooses a truck. The driver has 2 minutes to accept or reject (a rejection needs a reason).
5. On rejection or timeout, the customer chooses another truck.
6. On acceptance, the customer has 5 minutes to pay the deposit. Otherwise the truck is released.
7. The driver updates the status: on the way, arrived, towing, delivered.
8. The customer pays the balance. The job is completed and a receipt is generated.

## Request statuses
`searching → awaiting_deposit → accepted → on_the_way → arrived → towing → delivered → completed`, or `cancelled`.

## Pricing (KES)
| Type | First 5 km | Each extra km |
|---|---|---|
| Flatbed | 4,000 | 150 |
| Hook | 2,500 | 120 |

- Distance is the road distance from pickup to drop-off.
- The deposit is 30% of the total. Amounts are whole shillings.
- The server calculates all prices. Never trust an amount sent by the browser.

## Payments
- Paystack only, using M-Pesa STK push in KES. Test mode during development.
- The customer enters a phone number in the app, then the PIN on their phone.
- Send amounts to Paystack in subunits (KES × 100).
- Mark a payment successful only after server-side verification or a webhook with a valid signature. Handle repeated webhooks safely.
- Both the customer and the assigned driver can see the payment record.
- Driver payouts are out of scope.

## Location
- Browser Geolocation API, Supabase Realtime, Leaflet (React Leaflet), OpenStreetMap, OSRM for routing, Nominatim for place search (no search-as-you-type on the public server).
- Share live location only during an active job, between that customer and driver. Available drivers also update their location so they can be listed.
- Tracking works only while the app is open.

## Tech stack
- Next.js (App Router) with TypeScript
- Plain CSS with CSS Modules
- Supabase: Postgres, Auth, Realtime, Row Level Security, Cron
- Paystack, Vercel, GitHub
- Hugeicons (`@hugeicons/react`, `@hugeicons/core-free-icons`)

## Database
Tables: `profiles`, `trucks`, `rates`, `requests`, `job_offers`, `payments`. All schema changes are saved as migration files in the repository.

## Security
- Separate sign-up and sign-in pages for customers and drivers.
- Row Level Security on every table. A user reads only what belongs to them or their job.
- Writes go through server code, which checks the user's identity, role and record ownership. Live location uses one restricted database function.
- The Supabase secret key and Paystack secret key stay on the server, in environment variables. Never commit them.

## Design
- Mobile-first, calm, clear and thumb-friendly. Breakpoints at 768px and 1024px; no horizontal scrolling at 360px.
- Navy `#0B1F3A`, orange `#FF6B1A`, off-white `#F7F8FA`. Use navy text on orange.
- Plus Jakarta Sans. Radius: 12px buttons and inputs, 20px cards, 999px badges.
- Buttons: all variants 42px high, 14px (0.875rem) text, weight 400, optional icon before and/or after the text.
- Meet WCAG AA and respect reduced motion.
- 

## Phases
| Phase | Target | Scope |
|---|---|---|
| 1 | 3 Jan 2027 | Design system |
| 2 | 17 Jan | Database, accounts, truck registration |
| 3 | 31 Jan | Request, map, quote, truck choice |
| 4 | 7 Feb | Accept/reject, statuses, live tracking |
| 5 | 17 Feb | Payments and receipts |
| 6 | 28 Feb | Testing, deployment, documentation |

## Rules for the coding agent
- Read this file and inspect the repository before changing anything.
- Build only the task you were given.
- No Tailwind, UI libraries, CSS-in-JS or inline styles.
- Ask or flag when something is unclear. Do not guess.
- Run `npm run build` and `npm run lint` before reporting; both must pass.
- Report what changed, file by file, and what you could not verify.

## Out of scope
Operator dashboard, chat, ratings, native mobile apps, driver payouts.
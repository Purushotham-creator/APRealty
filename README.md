# AP REALTY CRM — Team CRM MVP

A React Native + Expo CRM with a responsive web app, PostgreSQL-backed shared records, and a premium black-and-gold theme. Docker Compose runs the web app, API, database, and optional Cloudflare Tunnel.

## Included in this first build
- Dashboard with lead counts
- Lead create, edit, delete and search
- Lead status pipeline
- Follow-up schedule
- Browser photo OCR with review before importing phone numbers
- Manual call logging, customer requirements, and do-not-call handling
- Follow-up reminders for unresolved contacts
- Home shortcuts for Projects, Customers, and Feedback
- Feedback records linked to customers/projects with separate testimonial permission
- AP REALTY profile logo and cover image branding
- Project create, edit, and delete with detailed project profiles (admin only)
- Shared project cover photos, photo/video galleries, and playback
- Per-project plot inventory with dimensions, square-foot area, facing, corner, price, and availability summaries
- Administrator and employee accounts with server-enforced permissions
- Public customer registration with private profile editing and matched project browsing
- Shared CRM records in PostgreSQL and project media in persistent Docker storage

## Run the Docker web app locally

1. Install and start Docker Desktop.
2. Copy the environment template and edit it:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Replace all placeholder values in `.env`. Use a unique random PostgreSQL password, a strong initial administrator password of at least 16 characters, and a separate session secret of at least 32 characters. Keep `.env` private; it is excluded from Docker builds and Git.
4. Build each image once, then start both instances:

   ```powershell
   docker compose --env-file .env build api1
   docker compose --env-file .env build frontend1
   docker compose --env-file .env up -d --no-build
   ```

5. Open `http://localhost:3001` and sign in with `ADMIN_USERNAME` and `ADMIN_PASSWORD` from `.env`. From **More**, the administrator can create employee accounts, reset their passwords, and disable accounts.

The deployment runs two API containers (`api1`, `api2`) and two frontend containers (`frontend1`, `frontend2`). Nginx distributes browser requests across the frontend instances, and each frontend distributes API requests across both API instances. PostgreSQL sessions and CRM records are shared; both API containers use the same persistent project-media volume. The Nginx gateway is the only service published on the host. PostgreSQL records and project media persist in named Docker volumes. Do not remove those volumes unless you intend to delete the stored CRM data.

## Publish a free HTTPS hostname from a home server

The suggested hostname is `crm.aprealty.co.in`, using the domain you provided. A subdomain does not require buying another domain, but you need to manage the domain's DNS. For a home server, a free Cloudflare DNS plan and Cloudflare Tunnel avoids opening router ports or needing a fixed public IP.

1. Create a Cloudflare account and add `aprealty.co.in`. Before changing nameservers, copy/verify the existing website, email, and other DNS records; changing nameservers without migrating them can interrupt those services.
2. In Cloudflare Zero Trust, create a tunnel and add a public hostname `crm.aprealty.co.in` routed to `http://gateway:80`. Cloudflare creates the tunnel DNS route.
3. Put the tunnel token in `.env` as `CLOUDFLARE_TUNNEL_TOKEN`.
4. Start the public tunnel profile:

   ```powershell
   docker compose --env-file .env --profile public up -d --no-build
   ```

5. Visit `https://crm.aprealty.co.in`.

The home PC and Docker Desktop must remain running and connected to the internet. Cloudflare account/domain setup and the tunnel token must be completed by the domain owner; this repository cannot change DNS records. Only expose the hostname after setting unique credentials and verifying backups.

## Roles and data access

- **Admin:** full access to customers, projects, plots, feedback, and account management.
- **Employee:** can browse projects and inventory and create/update their own CRM customer records and requirements. Employees cannot view other employees' customers, modify projects, manage users, access feedback, upload or delete project media, or delete customer records.
- **Customer:** can register from the sign-in page and sign in with their email or preferred username. They can view and update only their own profile and see sanitized projects matching their selected requirement and location. Customer accounts cannot access CRM leads, users, feedback, plot inventory, or project media.

Permissions are enforced by the API, not only hidden in the interface. The initial administrator is configured through `.env`; no credentials are committed. Employee accounts are created by an admin. The sign-in page highlights **Create a Customer Account**. Customers first register with an email address and password, then sign in and complete their contact and property requirements. The account is not matched to projects until the profile is saved; only suitable project details are then shown. Customer details are stored separately from CRM records. Employees can change their own password; admins can reset or disable accounts.

Administrators categorize each project as **Plots** or **Forming land**. Customer project matching uses that category and text matches against the profile's preferred location and project location/nearby developments.

The first administrator login can migrate existing browser-local CRM data if the server database is empty. Sign in as an admin first when migrating; employees cannot migrate old local projects or customer records.

## Development

Run the workflow tests with:

```powershell
npm install
npm test
```

`npm start` and `npm run web` start Expo's development server; they do not start PostgreSQL or the API. The supported shared CRM deployment is Docker Compose. For a native Expo development build, configure `EXPO_PUBLIC_API_URL` to the HTTPS API hostname before bundling; the Docker deployment targets the web app.

## Import and follow up on photo contacts
1. In the web app, open **Customers** and select the scan/photo button.
2. Choose a contact-list image. OCR runs in the browser; carefully review, edit, or remove each number before importing. Duplicate numbers are skipped, and customer names can be left blank.
3. Open an imported lead, use **Call customer** (or copy the number), then record the call result, project interest, requirements, budget, timeline, and preferred call time.
4. Mark contacts who decline further calls as **Do not call**. This disables calling from the app and clears their reminders.
5. After a **No answer** result, the app schedules reminders for days 1, 3, and 7 at 10:00 AM local time. If you connect, the cadence stops; set any next follow-up yourself.

The selected OCR image and extracted phone numbers are processed in the browser and are not uploaded by the app. The OCR worker and English language data may be downloaded from their public CDN the first time OCR runs. Imported customer records are saved to the shared server after review. Browser notification timers are still local to the open browser tab.

Browser notifications require permission and a supported secure browser context. Timed notifications are best-effort while the CRM tab remains open; if the tab or browser is closed or suspended, use the in-app Follow-ups list to review overdue tasks.

The Home screen presents Projects, Customers, and Feedback as quick-access cards while keeping upcoming follow-ups visible. Feedback can be linked to an existing customer and project; public testimonial permission is a separate choice and defaults to private.

The AP REALTY logo and cover photo are stored in the `assets` folder and shown in the shared app header/profile and Home banner.

In **Projects**, administrators can select **Add project** to enter a project name, location, type, approval status and authority, nearby developments, facilities, description, social media links, cover photo, and gallery media. Employees can view project details and inventory. Plot numbers must be unique within a project and phase; area is calculated from complete side dimensions or entered in square feet. In the Docker web deployment, project data and uploaded media are stored on the server.

The Projects screen also offers an explicit, duplicate-protected **Import Anjani Srikaram layout** action. It imports the 683 plot records exposed by the source website's interactive map, preserving each source status, map background color, dimensions, phase estimate, and review flags. The project profile highlights **Residential Plots** and **NUDA Approved** (Nellore Urban Development Authority); this approval is presented as a source-website claim, with a reminder to verify official documents because the same site also describes the layout as proposed. Use **View layout map only** to see the captured map image by itself, or open the original map image directly. The site overview claims 688 plots, so the five records absent from map hotspots are not fabricated. Plots with incomplete dimensions and no source area have no calculated area. Inventory classifies plots by background fill (green = Available, yellow = Booked, red = Registered), not by tooltip or font color; only Available plots are shown, with the road-facing direction highlighted in each row. Booked, Registered, and unmapped-color records remain saved but hidden.

Each plot displays square feet, square yards, guntas, and ankanams. Area is calculated from the average of the east/west sides multiplied by the average of the north/south sides; irregular plots are estimates. Conversions use 9 sq ft per square yard, 1,089 sq ft per gunta, and 72 sq ft per ankanam. Complete side dimensions can also supply square feet when adding or editing a plot.

Every Anjani plot displays a highlighted, gently pulsing phase price: Phase-I ₹1.30 L, Phase-II ₹1.20 L, and Phase-III ₹1.15 L per plot. A plot-specific price can override its phase price in the plot editor; leave the override blank to use the phase price. Plots without a recognized phase or price display **Price: Not set**.

The project list summarizes total plots, available plots by cardinal facing, marked corner plots, and the average price of available plots with a known price. Corner totals count only plots explicitly marked as corner; the imported map does not identify corner plots.

In a project's **Plot inventory**, select the document icon to import a local PDF, CSV, TSV, text, or JSON plot list. Use a table with a plot-number column and headers such as Status, Facing, Dimensions, Area, Phase, Corner, and Price. Review the extracted rows and correct any uncertain availability before importing. Explicitly available plots are shown; reserved, sold, and unverified-status records remain stored but hidden. Re-importing updates matching plot numbers, and repeated rows in the same file are skipped. PDF import reads selectable text; scanned/image-only PDFs must first be exported as CSV or Excel and saved as CSV. Documents are processed locally and are not uploaded. Excel workbooks should be exported as CSV before import.

All project cards use the same inventory labels; unknown values display **Not available**. Add one or more social media platform names and post/profile URLs while editing a project; saved links appear on the project detail page and open when selected.

Run `npm test` for phone parsing, follow-up cadence, plot inventory/document parsing, authentication, and role-permission tests.

## Important MVP boundaries
This is an early self-hosted team CRM, not a fully hardened enterprise service. It has password login, server-side role checks, rate-limited login, HTTP-only secure session cookies, PostgreSQL persistence, and an HTTPS tunnel configuration. It does not yet include MFA, audited business actions, automated off-site backups, password recovery by email, Meta lead sync, WhatsApp Business integration, push notification service, or payment processing. Protect the home server and database volumes, keep software updated, and maintain tested backups.

## Next production milestones
1. Add automated encrypted backups and restore tests.
2. Add MFA, audit logs, and password recovery.
3. Improve concurrent edits with record-level APIs and conflict resolution.
4. Add Meta Lead Ads webhooks and WhatsApp Business Platform.
5. Add server-managed reminders/push notifications.
6. Configure EAS Build and App Store / Google Play signing and release.

Bundle identifiers currently set to `com.aprealty.crm` for both platforms; confirm ownership/availability before store submission.

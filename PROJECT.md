# AP REALTY CRM — Project Handbook

This document describes the current application, how its main parts fit together, how to run and test it, and what is needed to continue development.

## 1. Product summary

AP REALTY CRM is a customer and property management app for Android, iOS, and web. The Docker deployment serves the responsive Expo web app through two frontend instances, routes API requests to two Node API instances, and uses PostgreSQL plus an optional Cloudflare Tunnel. The interface uses a black-and-gold AP REALTY theme.

The current release is an early self-hosted team CRM with a separate customer portal. Team members share server-backed CRM records; self-registered customers can edit only their own profile and see sanitized projects matching their requirement and preferred location. Project media is uploaded to server storage. Native Expo builds require an API URL and have not yet been validated against the shared deployment.

## 2. Technology

- React 19 and React Native 0.81
- Expo SDK 54
- React Native Web for browser use
- Express 5 API with password authentication and server-enforced roles
- PostgreSQL for users, sessions, shared CRM state, and media metadata
- Docker Compose volumes for PostgreSQL and uploaded project media
- Cloudflare Tunnel option for public HTTPS access from a home server
- AsyncStorage retained for one-time migration of older local CRM data
- Expo document storage for native project media when not using the web deployment
- Expo Image Picker, Document Picker, Contacts, and Video
- Tesseract.js for browser photo OCR
- PDF.js for browser PDF text extraction
- Node's built-in test runner for workflow tests

The supported package scripts are defined in `package.json`:

```powershell
npm install
npm start
npm run web
npm run android
npm run ios
npm run build:web
npm run serve
npm test
```

`docker compose --env-file .env up -d --no-build` starts the supported shared web deployment after building one API image and one frontend image. It runs two containers from each image behind an Nginx gateway, plus PostgreSQL. `npm start` and `npm run web` start Expo only; they do not start the API or database. Native builds need `EXPO_PUBLIC_API_URL` set to an HTTPS deployment and require additional session/media validation.

## 3. Repository layout

| Path | Responsibility |
| --- | --- |
| `App.js` | Main app component, state, navigation, screens, forms, and workflow orchestration |
| `leadWorkflow.js` | Indian mobile number normalization, OCR number extraction, and follow-up cadence |
| `projectWorkflow.js` | Plot validation, dimensions, area conversions, availability, pricing, and inventory summaries |
| `plotDocumentWorkflow.js` | CSV/TSV/text/JSON parsing, PDF text-row parsing, and status normalization |
| `projectMediaStore.js` | Save, load, and delete project media in browser or native storage |
| `crmApi.js` | Same-origin authenticated API client |
| `server/index.js` | Express API, authentication, sessions, role enforcement, and media storage |
| `server/auth.js` | Username validation and salted scrypt password hashes |
| `server/permissions.js` | Employee visibility and safe state-merge rules |
| `server/*.test.js` | Authentication and authorization unit tests |
| `anjaniSrikaramLayout.json` | Imported layout data for the Anjani Srikaram project |
| `assets/` | AP REALTY profile and cover images |
| `app.json` | Expo app identity and platform configuration |
| `Dockerfile` | Production API image |
| `Dockerfile.frontend` | Expo web export and Nginx frontend image |
| `nginx/` | Frontend API routing and gateway load balancing |
| `docker-compose.yml` | PostgreSQL, two API instances, two frontend instances, gateway, and optional Cloudflare Tunnel |
| `.env.example` | Secret/configuration template; copy to ignored `.env` |
| `babel.config.js` | Babel configuration for Expo |
| `*Workflow.test.js` | Tests for the standalone workflow modules |
| `README.md` | User-facing feature and setup guide |
| `PROJECT.md` | Engineering and product handbook |
| `dist/` | Existing generated web output; not the source of the app |

`App.js` currently contains most presentation and coordination logic. The workflow helpers are separated into CommonJS modules so they can be tested independently.

## 4. Application areas

### Home

Shows lead counts, workspace shortcuts, upcoming follow-ups, and recent customers.

### Customers

Supports customer create/edit, search and status filtering, contact details, project interest, requirements, budget, consent, call notes, call history, and follow-up dates. Admins can view and manage all customers. Employees can create and edit only their own records; the API assigns ownership, filters other employees' records, and prevents employee deletions.

Phone numbers are normalized to `+91` format and validated as Indian mobile numbers. A customer marked **Do not call** cannot be called from the app and has pending reminders cleared.

### Photo contact import

In the browser, users can select a contact-list photo. Tesseract.js extracts candidate numbers, which are reviewed and edited before import. Invalid and duplicate numbers are skipped. The selected image and OCR text are processed locally by the app; the OCR worker and language data may be fetched from a public CDN on first use.

### Follow-ups

Manual follow-up dates and unanswered-call reminders appear in an in-app schedule. The unanswered-call cadence creates reminders for days 1, 3, and 7 at 10:00 AM local time. Repeated no-answer results advance the cadence; a connected result or opt-out clears it.

Browser notifications require permission and a supported secure browser context. Timers are best-effort while the app tab remains open; the in-app schedule remains the reliable place to review tasks. Push notifications are not implemented.

### Projects

Projects can store location, type, status, approval details and verification notes, nearby developments, facilities, description, social links, cover media, gallery media, and plot inventory. Admins can add/edit/delete projects and inventory. Employees can view projects and inventory only.

Administrators also set a customer requirement category (**Plots** or **Forming land**). Customer project results are filtered server-side by category and text matches in project location or nearby developments; customer responses omit plot inventory, approvals, media, and other CRM-only fields.

### Customer portal

Visitors can register with their name, contact number, email, password, property requirement, and conditional requirement details. A preferred username is optional; customers can sign in using either that username or their email. Customers can edit their own profile and requirement. The API returns only their profile and filtered project summaries; they cannot access CRM state, user administration, feedback, project media, or plot inventory.

Docker web project photos and videos are uploaded to the server and stored in the `project_media` volume. Media endpoints require authentication; uploads and deletion are admin-only. Existing browser-local media is uploaded during first-admin migration when the server database is empty.

### Plot inventory

Plots support plot number, phase, dimensions, area, facing, corner flag, price, and availability. Availability is explicit: only plots marked available are displayed in the inventory list; reserved, sold, and records needing review remain stored.

If complete E/W/N/S dimensions are supplied, area is estimated as:

`average(E, W) × average(N, S)`

Conversions use 9 sq ft per sq yd, 1,089 sq ft per gunta, and 72 sq ft per ankanam. The dimensions-based result is an estimate, especially for irregular plots.

Plot documents can be imported from CSV, TSV, text, JSON, or browser PDFs with selectable text. Imports can update matching plot records; duplicate rows in one document are skipped. Scanned/image-only PDFs are not OCRed by the PDF importer.

The optional Anjani Srikaram import contains 683 map records. Availability is classified by recorded background fill color, not by tooltip text. The project's approval details are presented as source-site claims and include a verification note; the app does not independently verify approvals.

### Feedback

Feedback entries can link to an existing customer and project. Permission to share a public testimonial is recorded separately and defaults to private.

### More

Provides sign-out and password change for every user. Admins can create admin/employee accounts, reset other users' passwords, and enable/disable accounts. Employees cannot manage users. Payments and reports remain future work.

## 5. Data and persistence

The server stores CRM records in a singleton `crm_state` PostgreSQL row with a monotonically increasing version:

```json
{
  "leads": [],
  "projects": [],
  "feedback": []
}
```

Leads can include customer fields, call history, consent state, and reminders. Projects can include project metadata, media references, plots, and import metadata. Feedback can include linked customer/project identifiers and testimonial permission.

`app_users` stores username, scrypt password hash, role, and active state. `customer_profiles` stores customer contact details and requirement data separately from CRM leads. `user_sessions` stores server-side Express sessions in PostgreSQL. `project_media` stores uploaded media metadata; the actual files are kept in a named Docker volume. The PostgreSQL database is also stored in a named volume.

On the first successful admin sign-in, if the remote state is still empty (version zero), the app can migrate the previous `@ap-realty-crm-v1` browser state and upload browser-local project media. Employees must not perform this migration. Once the remote database has changed, legacy data is not automatically merged.

Writes use optimistic version checks. If another session changes the shared state first, the server rejects the stale write with HTTP 409; the app blocks further saves and prompts the user to reload server data instead of silently overwriting the newer state. Employee writes merge only employee-owned leads; project and feedback data are retained server-side.

The database and media volumes persist across container replacement. They are deleted by `docker compose down --volumes`; avoid that command unless intentionally removing all CRM data. No automated off-site backup is included yet.

## 6. Important implementation boundaries

- `App.js` is large and owns state, screen composition, forms, and platform-specific orchestration.
- Workflow helpers should remain UI-independent where practical; they are directly unit-testable.
- OCR is currently browser-only; native users can add contacts manually or use the native contact picker.
- PDF text extraction is currently browser-only. CSV/TSV/text/JSON imports are supported through the document picker.
- Browser reminder timers are not guaranteed when the tab is closed or suspended.
- Admins have full application access. Employees can view projects, view only their own CRM customer records, and create/update their customer requirements. They cannot view other employees' customers, modify projects, manage accounts, delete customers, or access feedback. Customer accounts can only manage their own separate profile and access server-filtered public project summaries.
- API role checks are authoritative; hiding UI controls is not the security boundary.
- Passwords use salted scrypt hashes. Sessions are stored in PostgreSQL and use HTTP-only/SameSite cookies; Secure is enabled for HTTPS requests, including proxied production traffic. Login attempts are rate-limited; mutation requests are same-origin checked.
- Cloudflare Tunnel provides an optional HTTPS route without opening home-router ports. Keep the Cloudflare token and app secrets in the ignored `.env` file.
- Native mobile use is not yet validated for session cookies, API base URL, or server media.
- MFA, detailed audit logs, automatic off-site backups, tested recovery, and email password recovery are not implemented.
- The Expo identifiers are `com.aprealty.crm` for both Android and iOS; confirm identifier ownership and availability before store release.

## 7. Development and verification

Install dependencies and run the test suite:

```powershell
npm install
npm test
```

Run the Docker-backed shared web app:

```powershell
Copy-Item .env.example .env
# Edit .env and replace all secrets before continuing.
docker compose --env-file .env build api1
docker compose --env-file .env build frontend1
docker compose --env-file .env up -d --no-build
```

Open `http://localhost:3001`. The initial admin credentials are the `ADMIN_USERNAME` and `ADMIN_PASSWORD` values in `.env`.

Compose runs `api1` and `api2`, `frontend1` and `frontend2`, one gateway, and PostgreSQL. The API pair shares `aprealtycrm-api:local`; the frontend pair shares `aprealtycrm-frontend:local`, so each image needs to be built only once. View service health with `docker compose --env-file .env ps`. The gateway balances requests across both frontend instances; each frontend balances `/api/` requests across both API instances. The API instances share PostgreSQL-backed records/sessions and the `project_media` volume, so requests can move between containers without losing session or uploaded-media access. Only the gateway is exposed on host port 3001.

Run focused tests:

```powershell
npm test
```

The test command runs:

- `leadWorkflow.test.js`
- `projectWorkflow.test.js`
- `plotDocumentWorkflow.test.js`
- `server/auth.test.js`
- `server/permissions.test.js`

The tests cover phone parsing, reminder cadence, plot validation and area calculations, inventory summaries, layout classification, and document parsing. Changes to these workflows should include focused tests in the existing test files.

## 8. Suggested development roadmap

### Stage 1 — Secure operations

- Add encrypted off-site backups and documented restore drills.
- Add MFA, business-action audit logs, and password recovery.
- Add API integration tests and deployment monitoring.
- Review accessibility, data retention, and large-inventory performance.

### Stage 2 — Data and concurrency

- Replace whole-state persistence with record-level APIs and robust conflict resolution.
- Add migrations and a controlled local-data import/restore workflow.
- Validate native-app sessions and media upload against the hosted API.

### Stage 3 — Integrations and release

- Integrate Meta Lead Ads and WhatsApp Business Platform only after credentials, consent handling, and operational security are in place.
- Configure EAS Build, signing credentials, app-store metadata, privacy disclosures, and release pipelines.

## 9. DNS and web hosting

The planned free hostname is `crm.aprealty.co.in`, routed through Cloudflare Tunnel to `http://gateway:80`. The tunnel token and DNS route must be created in the user's Cloudflare account. The custom domain must be active on Cloudflare DNS; preserve existing website/email DNS records before changing nameservers. Cloudflare Tunnel opens an outbound connection from the home server, so no router port forwarding or static home IP is required. The home computer and Docker services still need to remain online.

## 10. Useful references

- `README.md` — setup and detailed feature instructions
- `package.json` — dependency versions and available npm scripts
- `app.json` — Expo name, slug, bundle identifiers, and plugins
- `.env.example` — local secrets template
- `docker-compose.yml` — local and public-tunnel service definitions

# CampusArena release instructions

The audit in PRODUCTION_AUDIT.md describes the original snapshot. These changes retain open registration for all email providers. The UI describes university and gender as self-reported. Never infer verified enrollment from a verified mailbox.

## Build and verify

Use Node 24 and install dependencies from the three lockfiles. Run from the repository root.

~~~sh
npm ci
npm run install:all
npx playwright install chromium
npm run check
~~~

The Windows test uses Microsoft Edge. Linux uses Playwright Chromium. MongoDB tests run locally on disposable instances and require a cached or downloadable MongoDB 8.2.6 executable. They do not use the configured application database. CI runs the build, lint, API tests and two-account browser test.

## Release sequence

1. Include new source files, existing tracked changes, lockfiles and workflow together. Build with npm run build. Serve client/dist through Express. Never publish the repository directory, root demo or server/.env. A separate static host needs SPA rewrites for /verify-email, /verify-email-result and /reset-password. Set VITE_PUBLIC_API_ORIGIN to the bare HTTPS API origin before building only for separate hosting.
2. Inject production environment settings using server/environment.example as a template. Explicitly set NODE_ENV=production, PORT, MONGO_URI including database name, a random JWT_SECRET from at least 32 bytes of entropy, APP_URL, API_URL, CLIENT_ORIGIN, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM and a monitored SUPPORT_EMAIL. Use bare HTTPS origins without trailing slashes. Supply only actual proxy IPs or CIDRs in TRUSTED_PROXY and ensure the proxy replaces forwarding headers. Keep secrets out of Vite variables.
3. Back up and test restoring the target database. Review the 90-day support-report retention policy before creating its TTL index. Older records can expire as soon as this index is created. Pause old application writes. Run npm --prefix server run migrate once per target database using a migration identity. It adds indexes, initializes token versions and converts legacy carpool times from Islamabad local time. Correct invalid times or overbooked rides flagged by the script, then rerun. It does not drop indexes. Do not run the old application against migrated data during rollout.
4. Run npm start with the service identity. Terminate TLS at the proxy. Check GET /api for a ready response. Startup requires the indexes and SMTP verification. Check database, SMTP health and rate-limit metrics during rollout. The quota windows are shared across replicas. Monitor legitimate campus traffic behind NAT and tune thresholds as needed.
5. Validate registration from an external provider, inbox confirmation, reset, two-account joining and attendance, rider approval and cancellation, support receipt and mobile navigation on staging. Confirm backup recovery, host capacity under projected load, monitoring and alert delivery before enabling public traffic. Do not log URL queries, authorization headers, message bodies or credentials.
6. For rollback, stop writes, redeploy the last compatible build and restore a tested snapshot if necessary. A code rollback cannot recover expired reports.

## Audit resolution map

| Findings | Implemented behavior |
|---|---|
| 1–3 | Verified access, viewer-specific membership, private rosters and attendance, unnamed session reviews for members, exact trip details restricted to owner and approved riders. All email domains accepted. |
| 4–5, 11–13 | Session controls use server-provided membership, account changes remount personal state, hosted sessions load on login, a shared clock drives expiry and host attendance gates reviews. |
| 6–9 | Explicit build origins, production checks, test-only verification token fallback, shared expiring request and email quotas, isolated release checks. |
| 10, 14–15 | Conditional joins version the session, capacity and end time are checked at write time, started sessions cannot be edited or cancelled, future cancellations are archived. Session capacity is 2–500 including the host. Duration is 15–1440 minutes. |
| 16–18 | Islamabad departure instants, private bookings, withdrawal, driver rosters and in-app cancellation status refreshed on focus and every minute while visible. Bikes allow one passenger, shared InDrive three and cars one to eight. A rejected request can be withdrawn before reapplying. |
| 19–23 | One-hour in-memory sessions end on reload or expiry. Logout and password reset invalidate all tokens. Explicit email confirmation, atomic token consumption, reset links, 72-byte bcrypt input cap and no active leaderboard. Existing users with longer passwords can use recovery. |
| 24 | Support stores paths without query strings or fragments. The service retries undelivered reports up to three times, then logs pending counts. Monitor these warnings and handle unresolved reports through the restricted database. |
| 25–29 | Indexed feeds use 24 records per page. Readiness, request IDs, JSON errors, graceful shutdown, isolated tests and browser CI are included. |
| 30 | Root demo identifies itself before data entry, permits external emails and reports failed storage writes. Production serves the branded React client. |

## Verification boundaries

Local tests exercise real MongoDB on a temporary database and mock email delivery. They cannot certify live DNS, SMTP delivery, TLS, cloud configuration, real device support, production capacity or recovery from a live backup.

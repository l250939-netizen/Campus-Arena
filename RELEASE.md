# CampusArena release instructions

**Private beta prepared locally. Launch pending.** Use the [Phase 5 runbook](BETA.md) for the split deployment. Earlier sections also cover single-server installations.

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

1. Include new source files, existing tracked changes, lockfiles and workflow together. Build with npm run build. Serve client/dist through Express. Never publish the repository directory, root demo or server/.env. A separate static host needs SPA rewrites for /verify-email, /verify-email-result and /reset-password. For the private beta use the same-origin Vercel proxy described in Phase 5. Leave VITE_PUBLIC_API_ORIGIN unset.
2. Inject production environment settings using server/environment.example as a template. Explicitly set NODE_ENV=production, PORT, MONGO_URI including database name, a random JWT_SECRET from at least 32 bytes of entropy, APP_URL, API_URL, CLIENT_ORIGIN, a monitored SUPPORT_EMAIL and one email provider as described below. Use bare HTTPS origins without trailing slashes. Supply only actual proxy IPs or CIDRs in TRUSTED_PROXY and ensure the proxy replaces forwarding headers. Keep secrets out of Vite variables.
3. Back up and test restoring the target database. Review the 90-day support-report retention policy before creating its TTL index. Older records can expire as soon as this index is created. Pause old application writes. Run npm --prefix server run migrate once per target database using a migration identity. It adds indexes, initializes token versions and converts legacy carpool times from Islamabad local time. Correct invalid times or overbooked rides flagged by the script, then rerun. It does not drop indexes. Do not run the old application against migrated data during rollout.
4. Run npm start with the service identity. Terminate TLS at the proxy. Check GET /api for a ready response. Startup requires the indexes and email provider verification. Check database, email provider health and rate-limit metrics during rollout. The quota windows are shared across replicas. Monitor legitimate campus traffic behind NAT and tune thresholds as needed.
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
| 19–23 | One-hour access tokens stay in memory. Users can opt into a seven-day remembered login. Logout and password reset invalidate all tokens. Explicit email confirmation, atomic token consumption, reset links, 72-byte bcrypt input cap and no active leaderboard. Existing users with longer passwords can use recovery. |
| 24 | Support stores paths without query strings or fragments. The service retries undelivered reports up to three times, then logs pending counts. Monitor these warnings and handle unresolved reports through the restricted database. |
| 25–29 | Indexed feeds use 24 records per page. Readiness, request IDs, JSON errors, graceful shutdown, isolated tests and browser CI are included. |
| 30 | Root demo identifies itself before data entry, permits external emails and reports failed storage writes. Production serves the branded React client. |

## Verification boundaries

Local tests exercise real MongoDB on a temporary database and mock email delivery. They cannot certify live DNS, SMTP delivery, TLS, cloud configuration, real device support, production capacity or recovery from a live backup.

## Versioned database changes

1. Back up the target and verify that every untagged record belongs to FAST Islamabad. Resolve exceptions before migration. Stop older writers and confirm the intended database before running the migration command above.
2. Use one migration runner. [The runner](server/migrate.js) executes the ordered list under [migrations](server/migrations). Step 001 normalizes legacy ride fields and token versions. Step 002 assigns FAST Islamabad only where university is absent. It preserves existing campus assignments.
3. Each successful step records its ID in schema_migrations. After an interruption, correct the cause and rerun. Index creation runs on every invocation, including retries. New campus indexes require additional space. Existing indexes remain until separately reviewed.
4. Check the migration IDs, indexes and remaining untagged records. Smoke test with an external account and check campus boundaries before reopening traffic. If a data rollback is necessary, stop writes and restore the verified backup with its matching application version.
5. For future changes, add a numbered, repeatable up function, append its ID to the runner, and test fresh and partially migrated databases. Leave applied files unchanged.

## Operating at zero additional software cost

- [Email](server/services/email.js) defaults to the existing SMTP adapter and also supports Brevo over HTTPS. A replacement supplies requiredSettings, configured, verify and send. Retest verification, reset and queued support delivery when switching. Local tests use simulated delivery. Live delivery depends on provider quotas.
- [Storage](server/services/storage.js) supports private local write-once objects up to 5 MiB each. No upload route is enabled. Local files are for development only. Before enabling uploads across server instances, supply durable shared write, read and remove operations, enforce authorization and set a total quota.
- This release still uses the existing Express process and MongoDB. Rate limits already use MongoDB. In-process timers need a deployment plan before moving to multiple instances or serverless functions. Measure connection count, database size, API latency and mail failures before buying capacity. No paid dependency is required to run locally.

## Phase 2 rollout checks

- Deploy browser and API together. Use same-site HTTPS origins, preferably a single origin, for the Strict cookie. If a separate API host is on an unrelated site, proxy the API through the frontend origin and check cookie forwarding. Ordinary email login remains available without remembered login. Test with a non-university mailbox and a shared device. Verify that logout and password reset prevent restoration.
- Phase 2 uses optional user fields with defaults. No extra data migration is required beyond Phase 1. Use only disposable accounts to exercise deletion. It permanently removes hosted activities for everyone, associated reviews, participation, carpool requests and reports matching the address. Previously sent mail and backups are outside the application database.
- [Deletion](server/services/deleteAccount.js) uses a ten-minute lease and repeatable operations for standalone MongoDB. Multiple collections cannot be changed atomically in this setup. After interruption, inspect for partial cleanup and retry after the lease expires. Test concurrent writes before a public rollout. Consider transactions or a durable cleanup worker as volume grows.
- Monitor query time for literal searches and host rating aggregation. At higher volume consider a search index, precomputed host averages and an event inbox. The current notification summary needs no separate paid worker or subscription.

## Phase 3 rollout

1. Use the existing migration runner to build the new safety, moderation, suspension and retention indexes before production startup. No paid infrastructure or extra background job is required.
2. Identify the intended moderator by checking the verified account and university in the target database. Set the server-only setting `ADMIN_USER_IDS` to the exact MongoDB user ID, or a comma-separated list of IDs. Leave it empty for no administrators. Restart all API instances and sign in again. Never grant privileges by campus domain, registration order or a browser setting. Remove IDs and restart to revoke privileges.
3. Assign two trusted moderators for each active campus before launch. A moderator cannot decide a report they submitted or one about them. Review the queue regularly. In-app reports do not notify emergency services. The emergency link is specific to Islamabad.
4. Check the operator identity, local requirements, privacy contact, retention schedule and appeal process before publishing the [policy drafts](client/src/features/safety/Policies.jsx). Keep the support mailbox monitored. Closed safety reports and audit records use 90-day TTL indexes. Open reports remain until a decision. Unblock or account deletion removes block records.
5. Use the Audit tab to investigate Pending or Check state records. Operations across collections are not atomic on standalone MongoDB. Check activity status, participant and seat cleanup, report decisions and blocks after an interruption. Reconcile partial writes before retrying. For larger deployments consider transactions, durable audit export and indexed visibility lookups. Suspension hides listings and prevents sign-in. It does not cancel existing activities or release reserved seats automatically.

## Phase 4 operating guide

### Free email options

Keep email credentials in the server environment. Leave EMAIL_PROVIDER unset or set it to smtp and configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM for the existing deployment. Alternatively set EMAIL_PROVIDER to brevo and supply BREVO_API_KEY and MAIL_FROM. Use a verified sender address without a display name. SUPPORT_EMAIL remains the recipient of bug reports. Neither provider limits registration by email domain.

The [Brevo free plan](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan) has a daily limit. Check it before launch. The [HTTPS adapter](server/services/brevo.js) checks [account access](https://developers.brevo.com/reference/get-account) at startup. Confirm actual [transactional delivery](https://developers.brevo.com/reference/send-transac-email) in staging before accepting users. Test verification, password reset and support mail. Do not enable paid overages. The application does not buy credits or switch providers on failure.

### Encrypted backups for small installations

1. Pause writes and background jobs. The [backup command](server/backup.js) captures ordinary collections, migration history and indexes. It does not snapshot a changing database, database users, infrastructure settings or app secrets. It rejects unsupported collection options and limits serialized data to 64 MiB. Allow extra RAM for encryption. Move to tested database-native backups before exceeding the limit.
2. Supply BACKUP_SOURCE_URI with an explicit database name and BACKUP_KEY containing 32 random bytes encoded as 64 hex characters, through a private environment. Keep the key separately from the archive. The CLI does not read .env. Run `node server/backup.js backup snapshot.arena-backup` from the repo root. Use a new file name for every backup. Store the encrypted copy outside the checkout and protect access.
3. Supply RESTORE_TARGET_URI pointing at a separate, empty, named database and the same BACKUP_KEY. Run `node server/backup.js restore snapshot.arena-backup`. The tool verifies the archive before writing. It refuses a nonempty destination. After an interrupted restore use a new empty destination.
4. Compare collection counts, indexes, dates, relationships and migration IDs. Keep outbound mail disabled during drills. Before a real cutover reconcile deletions, suspensions and queued mail since the snapshot, invalidate old sessions and outstanding verification and reset links, run the migration step and test readiness. Keep the prior database available until validation is complete.

### Repeatable checks

Run `npm run check` from the root for lint, build, isolated server tests and browser tests. The [Phase 4 server suite](server/tests/phase4.test.js) runs an indexed-query check, an encrypted recovery drill, security regressions and a 120-request read workload at concurrency 10 on a disposable database. The [browser suite](e2e/phase4.spec.js) uses Edge on Windows with three viewport profiles, simulated touch on phone and tablet, and intercepted temporary failures. This does not establish capacity on a free host or certify Safari and physical devices.

Run the existing release migration before starting the new server in production. The MongoDB application pool is bounded to ten connections per server per instance. Monitor total connections, slow query plans, free storage, email limits and 429 responses. Notification indexes trade storage and write cost for faster reads. As traffic grows, consider keyset pagination, precomputed ratings and shared job workers. A fully serverless backend needs an external trigger for retries.

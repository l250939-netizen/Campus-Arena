# CampusArena production checklist

## Can it run on Vercel?

Yes. For this revision, put the Vite project on Vercel and run Express on a persistent Node 24 host with MongoDB Atlas. The root index.html is a browser-only demo. This checklist is a release plan. No production environment has been verified here.

### Recommended split deployment

- [ ] Select client as the Vercel root, Vite as framework, npm run build and dist. Set VITE_PUBLIC_API_ORIGIN to the HTTPS API origin without a trailing slash and rebuild. Without it the deployed browser calls the frontend origin. Keep secrets off the client.
- [ ] Serve the React entry on /verify-email, /verify-email-result and /reset-password. Test all three by opening a new tab directly. [Vercel Vite guide](https://vercel.com/docs/frameworks/frontend/vite)
- [ ] Deploy the API from server with npm ci --omit=dev and npm start. Supply NODE_ENV=production, APP_URL and CLIENT_ORIGIN pointing to the frontend, API_URL pointing to the API and the server-only settings in [RELEASE.md](RELEASE.md). Give previews a separate test database and mail environment.
- [ ] Rotate the previously exposed JWT key and database credentials. Verify old credentials no longer work. Review account access and log retention. Removing files from Git cannot revoke credentials.
- [ ] Restrict Atlas network access to your host. Back up and restore a staging copy. Check the support retention policy before npm run migrate in server. Its TTL index can expire existing reports over 90 days old. Startup checks indexes and SMTP.
- [ ] Verify proxy trust, HTTPS, actual browser CORS preflight and frontend security headers. The Express headers only cover responses served by Express. Confirm separate users behind the campus NAT can register without exhausting shared quotas.
- [ ] Test GET /api, external mailbox delivery, reset, verification, support retries and recovery after a process restart. Monitor delivery failures, DB connections, latency, 429s and 5xx responses. Rehearse rollback.

### Additional work if Express must run on Vercel too

- [ ] Expose an Express entry that awaits validated, reusable database initialization before serving requests. Exporting server/app.js alone skips server/server.js and leaves readiness unset. Bound each pool and test concurrent cold starts. [Mongoose connection reuse](https://mongoosejs.com/docs/lambda.html)
- [ ] Keep static assets on the frontend. Vercel ignores express.static. Run migrations separately from request startup. [Vercel Express guide](https://vercel.com/docs/frameworks/backend/express)
- [ ] Replace the five-minute interval with a secured scheduled worker or external queue. Confirm schedule support on your plan, prevent duplicate sends and alert on missed work. [Cron operations](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs)
- [ ] Password recovery now records work in MongoDB before responding. If moving the API to functions, provide a reliable trigger for [recovery retries](server/services/recovery.js) alongside queued support mail. Verify delivery through cold starts and temporary provider failures. [Sending email on Vercel](https://vercel.com/kb/guide/sending-emails-from-an-application-on-vercel)

## Review checklist for AI-assisted code

A [study of 733 generated snippets](https://arxiv.org/abs/2310.02059) flagged security weaknesses in 24.2% of its JavaScript sample. That percentage describes snippets in that study, not the probability an app is insecure. [OWASP's guidance](https://cheatsheetseries.owasp.org/cheatsheets/Secure_Coding_with_AI_Cheat_Sheet.html) highlights dependency mistakes, hidden instructions and tests that quietly stop checking real behavior. The checks below apply those lessons to this repository. Mark each item only with evidence from the release candidate.

### Before merging

- [ ] Trace a feature from button to API, stored data and rendered result. Compare response fields with what React reads.
- [ ] Review generated diffs for unrelated edits, disabled checks, permissive defaults, copied credentials and untrusted instructions. Check the built bundle and Git history too.
- [ ] Verify new package names, maintainers, versions and install scripts. Install from lockfiles in a clean checkout. Audit root, server and client.
- [ ] Confirm authentication, ownership and field-level privacy on the server. Test guest, unverified, owner, member and unrelated accounts. Verify list and detail responses separately.
- [ ] Check login expiry, logout, reused links, password resets, account switching and stale requests. Never infer enrollment from a verified external email.
- [ ] Validate sizes, dates, time zones and integer capacities server-side. Test simultaneous final-seat bookings, duplicate clicks and stale edits.
- [ ] Test real database constraints and migrations. Ensure tests cannot reach live data. Review test edits for weakened assertions or over-mocking.
- [ ] Run npm run check. Inspect failed logs for accidental secrets. Record the commit tested.

### Before inviting students

- [ ] Verify mobile layouts, keyboard navigation, visible focus, zoom, reduced motion and screen-reader form labels.
- [ ] Walk through empty, loading, expired, rejected, offline and retry states. Verify notifications are visible after actions.
- [ ] Complete session creation, joining, attendance and review with two accounts. Repeat for carpool approval, cancellation, withdrawal and restricted visibility.
- [ ] Confirm real mail links survive scanners and open on a different device. Mocked mail tests cannot establish delivery.
- [ ] Load-test realistic history and campus traffic. Check pagination, indexes, rate limits, database pool use and provider spending caps.
- [ ] Assign responsibility for monitoring, abuse reports, retention, backup restores and rollback. Record evidence and unresolved risks before launch.

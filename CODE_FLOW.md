# CampusArena from click to database

Start with one question. When Sara clicks **Join Session**, what makes the next person see one fewer seat?

React handles the click. Express identifies Sara and checks the rules. MongoDB records her membership. React asks the API for fresh data and draws the new count. Another open browser sees the change when it refreshes its feed. There is no live socket broadcasting session changes.

## Where to change a feature

[App.jsx](client/src/App.jsx) owns login state, navigation and expiry. [Sessions](client/src/features/sessions/Sessions.jsx) and [Carpools](client/src/features/carpools/Carpools.jsx) stay mounted while a user switches tabs so drafts survive. Signing out clears that state. [Reviews](client/src/features/reviews/useReviews.js) manages review forms and pagination. Both feeds reuse [Pager](client/src/components/Pager.jsx) and [Notices](client/src/components/Notices.jsx).

[The API client](client/src/services/api.js) chooses the configured origin, attaches credentials for signed-in requests, parses JSON and turns failures into errors. Auth uses the error status and verification details to offer a resend. [useFeed](client/src/useFeed.js) cancels stale requests when the page or filter changes.

On the server, [routes](server/routes) connect URLs and middleware to [controllers](server/controllers). [Services](server/services) hold reusable rules such as carpool validation, session summaries and verification tokens. Unexpected failures go through [error middleware](server/middleware/errors.js). Password recovery and verification resend keep generic replies to protect account privacy.

[Campus middleware](server/middleware/campus.js) takes the university from the authenticated database account. Use its scoped queries for sessions, reviews, rides and related user lookups. Never use a submitted campus as the scope. Registration accepts external email providers. FAST Islamabad remains the sole registration choice. Email uniqueness and support reports are global. Before enabling another campus, define membership checks and transfer rules, update the registration UI and [registry](server/campuses.js), and test access in both directions. A verified email alone does not establish enrollment.

## Phase 2 user features

- [Remembered login](client/src/features/account/useAccount.js) is opt-in. The browser stores only the account ID in local storage. The [server](server/services/remember.js) sends a seven-day HttpOnly cookie restricted to the auth path. On home-page reload or after 55 minutes, the app exchanges it for a fresh one-hour access token. Verification and password reset links bypass restoration. Logout and password reset revoke both credentials through the account version.
- [Profile](client/src/features/account/Account.jsx) shows the verified address, university, editable name, private bio and host rating. The API accepts only name and bio edits. Deletion requires a password check. The UI also requires typing DELETE.
- [My activity](server/controllers/account.js) lists joined sessions until they end. The history tabs include past and cancelled sessions and rides, with the member's role or booking status. Search matches literal text in session titles or carpool areas. Category, direction and vehicle filters run before pagination.
- Notifications show the latest state of each relevant session and ride plus recent reviews, capped at 24 items. The app refreshes when the inbox opens and once per minute while visible. Marking updates read advances a timestamp for that account. This is a summary of current records. Deleted records disappear.
- [Host reputation](server/services/reputation.js) averages reviews across the host's non-cancelled sessions within the campus. Session cards show the average and review count. Only participants with confirmed attendance can submit a review after the session ends. Comments remain private to session members. Reviews have no effect on rewards.

## Phase 3 safety and administration

The [safety controls](client/src/features/safety/Safety.jsx) send the activity ID and type to the [safety routes](server/routes/safetyRoutes.js). The [resolver](server/services/safety.js) checks visibility and relationships first. A driver can report a rider from the roster and an approved passenger can copy trip details to share privately. Other users can report visible listings without receiving the driver's account ID.

Report first, then block. The block hides both parties' listings and reviews from each other. It removes direct host and guest relationships across sessions and rides, including previous participation. Members can still be in the same third-party activity. Profile lists blocks by activity label. Unblocking does not restore bookings. A user can only remove blocks they created.

The [admin dashboard](client/src/features/safety/Admin.jsx) uses campus-scoped counts and paginated lists. The API verifies admin access on each request. It permits exact email or ID lookup, account suspension and reactivation. Suspension revokes current access and remembered sessions. The moderation queue supports closing, dismissing or removing reported content. Removal cancels and redacts activities or deletes reviews. Reports about individual passengers and participants go through account review.

[Safety records](server/models/Safety.js) store block relationships, reports and an audit of safety actions and account deletion. Reports identify the reporter to campus admins. Audit records contain IDs, decisions, timestamps, outcomes and reasons. The API has no audit editing endpoint. These records are subject to database access and retention controls.

## Phase 4 request and recovery flow

[useFeed](client/src/useFeed.js) requests only active feeds. Changing filters resets the offset, and leaving a tab aborts its outstanding requests. The server reads up to 25 records, sends at most 24 and sets X-Has-More. This avoids a collection count and keeps the existing JSON array format. Offset pagination can still shift during concurrent edits.

[The API client](client/src/services/api.js) shows a delayed waiting notice. It makes one additional attempt for GET requests after connection failures or HTTP 502, 503 and 504 responses. It bounds the wait and respects short Retry-After values. Writes have a timeout and are never replayed automatically. If a result is uncertain, refresh before repeating an action.

[Password recovery](server/services/recovery.js) queues a timestamp on eligible accounts before the generic response. A worker claims a two-minute lease and attempts delivery immediately. Startup and the existing five-minute monitor retry eligible jobs for up to 15 minutes. Only the reset token hash is persisted after delivery. Each delivered link is valid for up to 30 minutes. If delivery is interrupted between provider acceptance and the database update, a retry can send another link. Request a fresh link if the backend slept through the retry window.

## Which copy are you looking at?

The GitHub history cleanup preserved the existing files on both branches. The release changes are still in the local working directory. This guide follows that local implementation and calls out important differences.

| What you open | What runs |
|---|---|
| [GitHub main at 21f1043](https://github.com/l250939-netizen/Campus-Arena/tree/21f104333caa6b02c19da5be76eed496b425075d) | Earlier React and Express app. Registration checks for nu.edu.pk, some lists are public, and logout acknowledges the request. |
| [GitHub rewards branch](https://github.com/l250939-netizen/Campus-Arena/tree/feature/rewards) | Earlier code with rewards. This branch is separate from main. |
| [Local React entry](client/src/main.jsx) | Updated client with open email registration, private feeds, attendance, bookings, password recovery and support. |
| [Root index.html](index.html) | Separate prototype using [js/script.js](js/script.js) and [css/style.css](css/style.css). It stores demo records in browser localStorage. Registration and joining are simulated. |

Opening the root HTML file never starts MongoDB or Express. Run the full application to test real user journeys.

## 1. What starts first?

From the project root, after setting up the development environment described in [Readme.md](Readme.md), run `npm run dev`. The root [package.json](package.json) starts two processes together.

| Process | What you see | What it does |
|---|---|---|
| Vite | Usually http://localhost:5173 | Serves the React application and updates it while you edit. |
| Node and Express | Usually http://localhost:5000/api | Handles HTTP requests and communicates with the database and mail server. |

**Browser startup.** [client/index.html](client/index.html) provides an empty root element. [main.jsx](client/src/main.jsx) mounts React into it. [App.jsx](client/src/App.jsx) renders the account screen and the rest of the app. JSX describes the HTML to display. [App.css](client/src/App.css) and [index.css](client/src/index.css) control appearance. [config.js](client/src/config.js) selects the API origin. The browser only needs the public API address.

**Server startup.** [server/server.js](server/server.js) imports [app.js](server/app.js), which loads environment settings and assembles the Express routes. `startServer()` validates [configuration](server/config.js), opens the Mongoose database connection, checks production indexes, verifies SMTP and starts listening. A periodic check monitors mail and pending support reports. Shutdown drains requests before disconnecting. Tests import the Express app separately so they can supply a disposable database.

**Production.** `npm run build` creates client/dist. `npm start` starts Express, which serves those files and the API together. A direct visit to /verify-email or /reset-password also loads the React entry point. See [RELEASE.md](RELEASE.md) for the database migration and release sequence.

## 2. Trace one click through the whole stack

Suppose Sara is logged in. Ali hosts a tennis session with three spaces total. One participant has already joined. The screen reads **2 / 3** because the host counts too.

~~~mermaid
sequenceDiagram
    actor Sara
    participant UI as React
    participant API as Express
    participant DB as MongoDB
    Sara->>UI: Join Session
    UI->>API: POST /api/sessions/:id/join with bearer token
    API->>DB: Load account and session
    DB-->>API: User and session records
    API->>DB: Add Sara only if the conditions still hold
    DB-->>API: Updated session or no matching record
    API-->>UI: JSON success or error
    UI->>API: Reload session feeds after success
    API-->>UI: joined=true and participantCount=3
    UI-->>Sara: Joined, 3 / 3
~~~

1. **Click.** Find `joinSession(sessionId)` in [Sessions.jsx](client/src/features/sessions/Sessions.jsx). The card passes its own MongoDB ID. The browser sends a POST request. The ID identifies the event. The bearer token identifies the account.
2. **Routing.** [app.js](server/app.js) mounts the session router at `/api/sessions`. Inside [sessionRoutes.js](server/routes/sessionRoutes.js), `router.post("/:id/join", ...)` matches the rest. Express puts the path value in `req.params.id`.
3. **Identity.** [authMiddleware.js](server/middleware/authMiddleware.js) verifies the signed login token, loads the corresponding User, checks its token version and attaches that user to `req.user`. [requireVerifiedUser.js](server/middleware/requireVerifiedUser.js) checks email verification. Calling `next()` passes control onward. Sending an error response stops this request.
4. **Rules.** The handler checks existence, ownership, audience, membership and end time. The server derives Sara's ID from `req.user`. A client cannot pick another participant by putting a different ID in the request body.
5. **Write.** Find `Session.findOneAndUpdate`. MongoDB checks the current capacity, time and eligibility as part of the write. `$addToSet` prevents duplicates. `$inc` increments the document version so stale edits can be rejected. If two people click for the last seat, only the first successful write still satisfies the capacity condition.
6. **Return.** The server returns JSON. The client checks `response.ok`, displays any error and reloads the lists after success. React reads the new state and renders the joined button. The host sees the full roster through a different endpoint.

The stored document and the response have different shapes. In this simplified example, the database holds `createdBy = Ali` and `participants = [Noor, Sara]`. Sara receives `owner: false`, `joined: true` and `participantCount: 3`. The server's `summary()` function decides which details she may see. An unrelated account does not receive the roster, attendance or private location.

## 3. How React remembers things

| Code | Meaning in this project |
|---|---|
| `App` | Holds the signed-in account and notice. Passing a new key to Arena creates a fresh screen when the account changes. This clears old drafts and personal results. |
| `Arena` | Owns the forms, filters, edits, shared clock and API request helper. It passes values and event handlers to child components as props. |
| `useState` | Remembers a value between renders. A setter schedules React to redraw the affected component. Typing in a form updates local state before any database write. |
| `useEffect` | Starts work associated with the current screen, such as an expiry timer. Cleanup cancels timers and listeners when dependencies change or the screen closes. |
| [useFeed.js](client/src/useFeed.js) | A reusable hook that fetches a page, tracks loading and errors, and aborts outdated requests when a filter or page changes. |
| `async` and `await` | Let the handler wait for an HTTP or database result while the browser or server can continue other work. |

The client loads the session feeds and notifications after login. The three ride feeds load when Carpools opens. Each has separate pagination and loading state.

| Variable | GET path | Question answered |
|---|---|---|
| explore | /api/sessions | Which sessions can I see? |
| hosted | /api/sessions/my | Which did I create, and who joined? |
| trips | /api/carpools?journeyType=… | Which upcoming rides match this direction? |
| driving | /api/carpools/my | Which rides do I manage? |
| riding | /api/carpools/bookings | What happened to my passenger requests? |

[page.js](server/utils/page.js) limits each response to 24 records. Offset 24 skips the first page. The clock can update countdowns without querying MongoDB every second. Ride decisions refresh on focus and periodically while the Carpools tab is visible. A refresh of the whole browser clears the in-memory login.

## 4. How authentication works

Read [Auth.jsx](client/src/components/Auth.jsx), [auth controller](server/controllers/auth.js), [auth service](server/services/auth.js) and [User.js](server/models/User.js) together.

| Action | Browser and server behavior |
|---|---|
| Register | The form sends name, email, password and profile choices. Express normalizes the email, validates it, hashes the password with bcrypt and saves an unverified User. External domains are accepted locally. |
| Verify email | The server generates a random token, stores its SHA-256 hash and expiry, and emails a link using the [email adapter](server/services/email.js). React reads the token from the link, clears the URL and waits for confirmation. POST /api/auth/verify-email atomically consumes the valid token. The link lasts 24 hours. |
| Log in | The server compares the supplied password with the stored bcrypt hash and checks verification. It signs a one-hour JWT containing the user ID and token version. React retains it in memory. |
| Use a private feature | The request helper sends the JWT in the Authorization header. Authentication checks who you are. Each route then decides what that user may read or change. |
| Log out | POST /api/auth/logout increments the account token version. Existing tokens from all devices become invalid. React clears the account and its screen state. |
| Recover password | POST /api/auth/forgot-password gives a generic reply. An eligible user gets a 30-minute reset link. POST /api/auth/reset-password consumes it, replaces the password hash and invalidates existing logins. |

Three values have different jobs. The password hash verifies a password. The random email token proves access to a mailbox. The JWT authorizes subsequent requests. Keep database credentials and the JWT signing key on the server.

## 5. What MongoDB stores

Mongoose models describe database records and enforce field types and constraints. An ObjectId is a record identifier. A reference stores another record's ID. `populate()` can retrieve selected information such as a participant's display name.

| Model | What it owns | Connection to other records |
|---|---|---|
| [User](server/models/User.js) | Profile, password hash, verification, recovery and token version | One person can host, join, review, drive or request rides. |
| [Session](server/models/Session.js) | Activity, audience, schedule, capacity, location and cancellation | References one host and participants. Attendance entries are embedded in this record. |
| [Review](server/models/Review.js) | Rating and optional comment | References a session and a reviewer. A unique combined index prevents duplicate reviews. |
| [Carpool](server/models/Carpool.js) | Driver, route, departure, price, seat count and status | Each passenger request is embedded with its user ID and decision. |
| [BugReport](server/models/BugReport.js) | Report, contact details, delivery attempts and status | Can be submitted without an account. The configured retention index expires reports after 90 days. |
| [Quota](server/middleware/quota.js) | Temporary request counts | Shared database counters enforce limits across server processes. |
| [SessionReward](server/models/SessionReward.js) | Historical reward records | Reward routes are disabled on main. |

## 6. Follow the other features

**Sessions and attendance.** A host submits `createSession()` to POST /api/sessions. Express assigns the creator and starts with empty participant and attendance lists. Hosts may edit or cancel future sessions. Cancellation archives the record. After the end time, the host uses `markAttendance()` to send a participant ID and a present or absent decision. The API checks that the caller hosts the event and the participant actually joined.

**Reviews.** [The review controller](server/controllers/review.js) checks the session and membership. The browser can ask for the current user's review at GET /api/reviews/session/:sessionId/mine. Posting a rating requires a completed session, a participant other than the host, and confirmed attendance. Session members can load the review list without reviewer names. The database enforces one review per participant per session.

**Carpools.** [The carpool controller](server/controllers/carpool.js) creates an offer with a departure instant calculated in Islamabad time. The browsing response contains the general area. A passenger sends POST /api/carpools/:id/request. The driver sees a pending request and approves or rejects it using PATCH /api/carpools/:id/requests/:requestId. Approval checks capacity and eligibility. Approved riders can see the private route. A rider can withdraw using DELETE /api/carpools/:id/request. A driver can cancel the entire ride using DELETE /api/carpools/:id. The extra word `request` changes which record is affected.

**Support.** [Support.jsx](client/src/components/Support.jsx) submits POST /api/support/bug-report to [supportRoutes.js](server/routes/supportRoutes.js). The server saves the report before attempting email. [reportDelivery.js](server/utils/reportDelivery.js) tracks attempts and temporarily reserves a report while sending so multiple workers do not retry it at the same time. A saved report can still be awaiting email delivery.

## 7. How to debug a feature yourself

1. Run the local app with a development database and a test mailbox. Open browser developer tools and choose **Network → Fetch/XHR**. Avoid sharing authorization headers, tokens or personal data.
2. Click Join Session. Look for the POST ending in /join. Inspect the status and response, then the GET requests that refresh the screen.
3. If there is no POST, inspect the button's disabled condition and click handler. If the POST fails, inspect the matching route. If the POST succeeds but the screen looks wrong, compare the refreshed response with the property names used in JSX.
4. In this app, 400 commonly signals invalid input or a business rule, 401 a missing or expired login, 403 insufficient permission, 404 a missing record, 409 a conflicting update, 429 a request limit and 503 a service problem. Read the JSON message for the specific reason.
5. Read [e2e/arena.spec.js](e2e/arena.spec.js) as an executable example. It follows two accounts through login, joining, attendance, review and account isolation. [server/tests](server/tests) covers the individual API rules against disposable MongoDB. Run `npm test` for backend checks and `npm run check` for lint, build, backend and browser checks.

**Practice question.** Where would you change the rule that the host counts as one seat? Start with the count in `summary()`, the database capacity condition in `findOneAndUpdate()`, the host's edit validation and the capacity tests. Changing only the number printed on the card would leave the database enforcing the old rule.

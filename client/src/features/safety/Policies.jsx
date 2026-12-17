import { useRef } from "react";
function Policy({ title, children }) {
  const ref = useRef(null);
  return (
    <>
      <button onClick={() => ref.current.showModal()}>{title}</button>
      <dialog className="safety-dialog" aria-label={title} ref={ref}>
        <button className="policy-close" onClick={() => ref.current.close()}>
          Close
        </button>
        <h2>{title}</h2>
        <p>CampusArena · December 17, 2026</p>
        {children}
      </dialog>
    </>
  );
}
export default function Policies() {
  return (
    <footer className="policies">
      <Policy title="Privacy policy">
        <h3>What we collect</h3>
        <p>
          We use your name, email, university, self-reported gender, bio,
          password hash and verification records to manage your account and
          activity eligibility. We store activity details, rosters, attendance,
          bookings, reviews, blocks, support requests and moderation records.
        </p>
        <h3>Who can see it</h3>
        <p>
          Verified accounts on your campus can browse listings, general areas
          and ratings. Hosts see participant names. Session members see the
          location and reviews. Drivers see applicants. Approved riders see the
          driver name and detailed route. Anyone with a verified mailbox may
          register. Avoid posting personal details in public fields.
        </p>
        <p>
          Campus administrators can see account names, email addresses, reports,
          reporter and subject IDs and audit records. Email providers process
          verification, recovery and support mail. Hosting and database
          providers process application data. We do not sell personal data.
        </p>
        <h3>Storage and retention</h3>
        <p>
          Access tokens stay in memory. Optional remembered login uses a
          seven-day cookie and an account ID in browser storage. Sign out on
          shared devices. Hashed rate-limit records expire after their short
          time windows. Feedback is linked to your account for deletion. Campus
          administrators can see the rating and comment. Feedback, support
          reports and audit entries expire after about 90 days. Open safety
          reports stay until reviewed and closed reports expire about 90 days
          after closure.
        </p>
        <p>
          Edit or delete your account in Profile. Deletion removes hosted
          activities, memberships, ride requests, reviews, blocks and support
          reports matching your email. Safety reports and audit records follow
          their own retention periods. Backups and mail already delivered may
          persist. Use Report a bug for privacy requests.
        </p>
      </Policy>
      <Policy title="Terms and conditions">
        <p>
          By using CampusArena you agree to these rules. CampusArena helps users
          arrange sessions and rides. Email verification confirms mailbox access
          only. University membership, identity, vehicle condition and driver
          qualifications are self-reported or unchecked.
        </p>
        <h3>Participation</h3>
        <p>
          Provide accurate information. Keep your login private. Respect
          eligibility, consent, attendance and booking limits. Do not harass,
          impersonate, spam, discriminate, manipulate reviews, share private
          information or evade blocks.
        </p>
        <h3>Rides</h3>
        <p>
          Users arrange transport and any shared costs directly. Drivers must
          have permission to drive, a valid licence and a roadworthy vehicle.
          Follow local rules and seat limits. Confirm the route, fare and
          vehicle yourself. Decline any trip that feels unsafe.
        </p>
        <h3>Enforcement</h3>
        <p>
          Report misconduct from a listing or roster. Moderators may remove
          content, cancel activities and suspend accounts. Use Report a bug to
          request review of a decision. Availability, attendance and transport
          are not guaranteed. Contact local emergency services for immediate
          danger.
        </p>
      </Policy>
    </footer>
  );
}

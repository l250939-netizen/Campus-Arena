import { Safety, RideSafety, TripCopy } from "../safety/Safety";
import FeedSearch from "../../components/FeedSearch";
import { useFeed } from "../../useFeed";
import Pager from "../../components/Pager";
import { useEffect, useState } from "react";
import Notices from "../../components/Notices";

const defaultCarpoolForm = {
  area: "",
  journeyType: "From Uni",
  startingLocation: "",
  destination: "",
  stops: "",
  journeyDate: "",
  departureTime: "",
  transportType: "Car",
  seatsAvailable: "",
  fareType: "Set Fare",
  fareAmount: "",
  notes: "",
  passengerPreference: "Anyone",
};

export default function Carpools({ user, authToken, view, now, request }) {
  const [query, setQuery] = useState("");
  const [offer, setOffer] = useState(false);
  const [carpoolForm, setCarpoolForm] = useState(defaultCarpoolForm);
  const [carpoolJourney, setCarpoolJourney] = useState("From Uni");

  const [carpoolSubmitting, setCarpoolSubmitting] = useState(false);
  const [carpoolError, setCarpoolError] = useState("");
  const [carpoolSuccess, setCarpoolSuccess] = useState("");
  const [editingCarpool, setEditingCarpool] = useState(null);

  const active = view === "Carpools" && Boolean(authToken);
  const trips = useFeed(
    request,
    "carpools?journeyType=" + encodeURIComponent(carpoolJourney) + "&" + query,
    active,
  );
  const driving = useFeed(request, "carpools/my", active);
  const riding = useFeed(request, "carpools/bookings", active);
  const reloadBookings = riding.load;
  const reloadDriving = driving.load;
  useEffect(() => {
    if (!active) return;
    let last = Date.now();
    const refresh = () => {
      if (!document.hidden && Date.now() - last >= 15000) {
        last = Date.now();
        reloadBookings();
        reloadDriving();
      }
    };
    const interval = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [active, reloadBookings, reloadDriving]);
  const {
    items: carpools,
    loading: carpoolLoading,
    load: loadCarpools,
  } = trips;
  const { items: myCarpools } = driving;
  const loadMyCarpools = () => Promise.all([driving.load(), riding.load()]);

  async function withdraw(id) {
    try {
      await request("/api/carpools/" + id + "/request", {
        method: "DELETE",
      });
      await Promise.all([riding.load(), trips.load()]);
    } catch (err) {
      setCarpoolError(err.message);
    }
  }

  function updateCarpoolForm(event) {
    const { name, value } = event.target;

    setCarpoolForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  async function createCarpool(event) {
    event.preventDefault();

    if (!authToken) {
      setCarpoolError("Please log in to create a carpool.");
      return;
    }

    const safeStops = carpoolForm.stops
      .split(",")
      .map((stop) => stop.trim())
      .filter(Boolean);

    const payload = {
      journeyType: carpoolJourney,
      area: carpoolForm.area,
      startingLocation: carpoolForm.startingLocation.trim(),
      destination:
        carpoolJourney === "From Uni"
          ? carpoolForm.destination.trim() || "FAST Islamabad Campus"
          : "FAST Islamabad Campus",
      stops: safeStops,
      journeyDate: carpoolForm.journeyDate,
      departureTime: carpoolForm.departureTime,
      transportType: carpoolForm.transportType,
      seatsAvailable:
        carpoolForm.transportType === "Car"
          ? Number(carpoolForm.seatsAvailable || 0)
          : 0,
      fareType: carpoolForm.fareType,
      fareAmount:
        carpoolForm.fareType === "Set Fare"
          ? Number(carpoolForm.fareAmount || 0)
          : 0,
      notes: carpoolForm.notes.trim(),
      passengerPreference: carpoolForm.passengerPreference,
    };

    if (
      !payload.startingLocation ||
      !payload.destination ||
      !payload.journeyDate ||
      !payload.departureTime
    ) {
      setCarpoolError("Please fill in the required carpool fields.");
      return;
    }

    if (payload.transportType === "Car" && payload.seatsAvailable < 1) {
      setCarpoolError("Carpool seats are required when choosing Car.");
      return;
    }

    if (payload.fareType === "Set Fare" && payload.fareAmount <= 0) {
      setCarpoolError("Set a valid fare amount.");
      return;
    }

    setCarpoolSubmitting(true);
    setCarpoolError("");
    setCarpoolSuccess("");

    try {
      await request(`/api/carpools`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setOffer(false);
      setCarpoolSuccess("Carpool published successfully.");
      setCarpoolForm({ ...defaultCarpoolForm, journeyType: carpoolJourney });
      await Promise.all([loadCarpools(), driving.load()]);
    } catch (err) {
      setCarpoolError(err.message);
    } finally {
      setCarpoolSubmitting(false);
    }
  }

  async function requestCarpoolJoin(carpoolId) {
    if (!authToken) {
      setCarpoolError("Please log in to request a carpool.");
      return;
    }

    try {
      const data = await request(`/api/carpools/${carpoolId}/request`, {
        method: "POST",
      });

      setCarpoolSuccess(data.message || "Join request sent successfully.");
      await Promise.all([loadCarpools(), riding.load()]);
    } catch (err) {
      setCarpoolError(err.message);
    }
  }

  async function decideCarpoolRequest(carpoolId, requestId, status) {
    try {
      const data = await request(
        `/api/carpools/${carpoolId}/requests/${requestId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status }),
        },
      );

      setCarpoolSuccess(data.message || "Request updated.");
      await Promise.all([loadCarpools(), driving.load()]);
    } catch (err) {
      setCarpoolError(err.message);
    }
  }

  async function cancelCarpool(carpoolId) {
    if (!authToken) return;

    try {
      const data = await request(`/api/carpools/${carpoolId}`, {
        method: "DELETE",
      });

      setCarpoolSuccess(data.message || "Carpool cancelled.");
      await Promise.all([loadCarpools(), driving.load()]);
    } catch (err) {
      setCarpoolError(err.message);
    }
  }

  function startEditCarpool(carpool) {
    setEditingCarpool(carpool);
    setCarpoolForm({
      journeyType: carpool.journeyType,
      area: carpool.area || "",
      startingLocation: carpool.startingLocation || "",
      destination: carpool.destination || "",
      stops: (carpool.stops || []).join(", "),
      journeyDate: carpool.journeyDate
        ? new Date(carpool.journeyDate).toISOString().slice(0, 10)
        : "",
      departureTime: carpool.departureTime || "",
      transportType: carpool.transportType || "Car",
      seatsAvailable: carpool.seatsAvailable || "",
      fareType: carpool.fareType || "Set Fare",
      fareAmount: carpool.fareAmount || "",
      notes: carpool.notes || "",
      passengerPreference: carpool.passengerPreference || "Anyone",
    });
    setCarpoolJourney(carpool.journeyType);
  }

  async function saveEditedCarpool(event) {
    event.preventDefault();

    if (!editingCarpool || !authToken) return;

    const updatedPayload = {
      journeyType: carpoolForm.journeyType,
      area: carpoolForm.area,
      startingLocation: carpoolForm.startingLocation.trim(),
      destination:
        carpoolForm.journeyType === "From Uni"
          ? carpoolForm.destination.trim() || "FAST Islamabad Campus"
          : "FAST Islamabad Campus",
      stops: carpoolForm.stops
        .split(",")
        .map((stop) => stop.trim())
        .filter(Boolean),
      journeyDate: carpoolForm.journeyDate,
      departureTime: carpoolForm.departureTime,
      transportType: carpoolForm.transportType,
      seatsAvailable: Number(carpoolForm.seatsAvailable || 0),
      fareType: carpoolForm.fareType,
      fareAmount: Number(carpoolForm.fareAmount || 0),
      notes: carpoolForm.notes.trim(),
      passengerPreference: carpoolForm.passengerPreference,
    };

    try {
      await request(`/api/carpools/${editingCarpool._id}`, {
        method: "PATCH",
        body: JSON.stringify(updatedPayload),
      });

      setEditingCarpool(null);
      setCarpoolSuccess("Carpool updated successfully.");
      await Promise.all([loadCarpools(), driving.load()]);
    } catch (err) {
      setCarpoolError(err.message);
    }
  }

  return (
    <>
      {" "}
      {view === "Carpools" && (
        <section className="carpool-section">
          <div className="carpool-header">
            <div>
              <h2>Campus carpools</h2>
              <RideSafety />
            </div>

            <div className="journey-tabs">
              {["From Uni", "To Uni"].map((journey) => (
                <button
                  key={journey}
                  type="button"
                  className={carpoolJourney === journey ? "active" : ""}
                  onClick={() => {
                    trips.setOffset(0);
                    setCarpoolJourney(journey);
                    setCarpoolForm((previous) => ({
                      ...previous,
                      journeyType: journey,
                      destination:
                        journey === "To Uni"
                          ? "FAST Islamabad Campus"
                          : previous.destination || "",
                    }));
                  }}
                >
                  {journey}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="offer"
            aria-expanded={offer}
            onClick={() => setOffer(!offer)}
          >
            {offer ? "Close ride form" : "+ Offer a ride"}
          </button>
          <Notices success={carpoolSuccess} error={carpoolError} />{" "}
          <div className="carpool-layout">
            {offer && (
              <form className="carpool-form" onSubmit={createCarpool}>
                <label>
                  General area visible to members
                  <input
                    name="area"
                    value={carpoolForm.area}
                    onChange={updateCarpoolForm}
                    placeholder="Sector or neighbourhood only"
                    maxLength={60}
                    required
                  />
                </label>
                <p>
                  Exact stops are shared after approval. Times are in Islamabad.
                  Bikes take one passenger and shared InDrive rides take three.
                </p>
                <div className="carpool-form-row">
                  <label>
                    Starting location
                    <input
                      type="text"
                      name="startingLocation"
                      value={carpoolForm.startingLocation}
                      onChange={updateCarpoolForm}
                      placeholder={
                        carpoolJourney === "From Uni"
                          ? "Main Gate, Library, Sports Complex"
                          : "Hostel, Sector, Landmark"
                      }
                      required
                    />
                  </label>

                  <label>
                    Destination
                    <input
                      type="text"
                      name="destination"
                      value={
                        carpoolJourney === "To Uni"
                          ? "FAST Islamabad Campus"
                          : carpoolForm.destination
                      }
                      onChange={updateCarpoolForm}
                      placeholder="Where are you heading?"
                      readOnly={carpoolJourney === "To Uni"}
                      required
                    />
                  </label>
                </div>

                <div className="carpool-form-row">
                  <label>
                    Stops (optional)
                    <input
                      type="text"
                      name="stops"
                      value={carpoolForm.stops}
                      onChange={updateCarpoolForm}
                      placeholder="Comma separated stops"
                    />
                  </label>

                  <label>
                    Journey date
                    <input
                      type="date"
                      name="journeyDate"
                      value={carpoolForm.journeyDate}
                      onChange={updateCarpoolForm}
                      required
                    />
                  </label>
                </div>

                <div className="carpool-form-row">
                  <label>
                    Departure time
                    <input
                      type="time"
                      name="departureTime"
                      value={carpoolForm.departureTime}
                      onChange={updateCarpoolForm}
                      required
                    />
                  </label>

                  <label>
                    Transport type
                    <select
                      name="transportType"
                      value={carpoolForm.transportType}
                      onChange={updateCarpoolForm}
                    >
                      <option value="Bike">Bike</option>
                      <option value="Car">Car</option>
                      <option value="Split InDrive">Split InDrive</option>
                    </select>
                  </label>
                </div>

                {carpoolForm.transportType === "Car" && (
                  <label>
                    Seats available
                    <input
                      type="number"
                      name="seatsAvailable"
                      min="1"
                      value={carpoolForm.seatsAvailable}
                      onChange={updateCarpoolForm}
                      required
                    />
                  </label>
                )}

                <div className="carpool-form-row">
                  <label>
                    Fare option
                    <select
                      name="fareType"
                      value={carpoolForm.fareType}
                      onChange={updateCarpoolForm}
                    >
                      <option value="Set Fare">Set Fare</option>
                      <option value="Decide in Person">Decide in Person</option>
                    </select>
                  </label>

                  {carpoolForm.fareType === "Set Fare" && (
                    <label>
                      Fare amount (PKR)
                      <input
                        type="number"
                        name="fareAmount"
                        min="0"
                        value={carpoolForm.fareAmount}
                        onChange={updateCarpoolForm}
                        placeholder="250"
                        required
                      />
                    </label>
                  )}
                </div>

                <div className="carpool-form-row">
                  <label>
                    Passenger preference
                    <select
                      name="passengerPreference"
                      value={carpoolForm.passengerPreference}
                      onChange={updateCarpoolForm}
                    >
                      <option value="Anyone">Anyone</option>
                      <option value="Girls Only">Girls Only</option>
                    </select>
                  </label>
                </div>

                <label>
                  Additional notes
                  <textarea
                    name="notes"
                    value={carpoolForm.notes}
                    onChange={updateCarpoolForm}
                    placeholder="Pickup instructions, luggage info, route notes, etc."
                  />
                </label>

                <button
                  type="submit"
                  className="submit-button"
                  disabled={carpoolSubmitting}
                >
                  {carpoolSubmitting ? "Publishing..." : "Create Carpool →"}
                </button>
              </form>
            )}

            <div className="carpool-list-panel">
              <h3>{carpoolJourney} carpools</h3>
              <FeedSearch
                field="Search by area"
                facet="transportType"
                options={["Car", "Bike", "Split InDrive"]}
                onSearch={setQuery}
              />
              {user && <Pager feed={trips} />}

              {carpoolLoading && <p>Loading carpools...</p>}

              {user && !carpoolLoading && carpools.length === 0 && (
                <p className="empty-state">
                  {query
                    ? "No matching rides. Try another area or vehicle."
                    : "No carpools available yet. Publish the first one for this route."}
                </p>
              )}

              <div className="carpool-grid">
                {carpools.map((carpool) => {
                  const isCreator = carpool.owner;
                  const ownedCarpool = myCarpools.find(
                    (item) => item._id === carpool._id,
                  );
                  const pendingRequests = (ownedCarpool?.requests || []).filter(
                    (request) => request.status === "pending",
                  );
                  const seatStatus =
                    carpool.approvedSeatCount +
                    " / " +
                    carpool.seatsAvailable +
                    " seats taken";

                  return (
                    <article key={carpool._id} className="carpool-card">
                      <div className="carpool-card-top">
                        <span className="category-pill">
                          {carpool.journeyType}
                        </span>
                        <span className="audience-pill">
                          {carpool.transportType}
                        </span>
                      </div>

                      <p>{carpool.area || "Campus route"}</p>
                      {!isCreator && (
                        <Safety
                          request={request}
                          kind="ride"
                          resource={carpool._id}
                        />
                      )}
                      {carpool.startingLocation && (
                        <p>
                          <strong>From:</strong> {carpool.startingLocation}
                        </p>
                      )}
                      {carpool.destination && (
                        <p>
                          <strong>To:</strong> {carpool.destination}
                        </p>
                      )}
                      {carpool.stops && carpool.stops.length > 0 && (
                        <p>
                          <strong>Stops:</strong> {carpool.stops.join(" • ")}
                        </p>
                      )}
                      <p>
                        <strong>Date:</strong>{" "}
                        {carpool.journeyDate.slice(0, 10)}
                      </p>
                      <p>
                        <strong>Time:</strong> {carpool.departureTime}
                      </p>
                      <p>
                        <strong>Fare:</strong>{" "}
                        {carpool.fareType === "Set Fare"
                          ? `PKR ${carpool.fareAmount}`
                          : "Decide in Person"}
                      </p>
                      <p>
                        <strong>Preference:</strong>{" "}
                        {carpool.passengerPreference}
                      </p>
                      <p>
                        <strong>Seats:</strong> {seatStatus}
                      </p>
                      {carpool.notes && (
                        <p>
                          <strong>Notes:</strong> {carpool.notes}
                        </p>
                      )}
                      <p>
                        <strong>Driver:</strong>{" "}
                        {carpool.creator?.fullName || "Shared after approval"}
                      </p>

                      {isCreator && pendingRequests.length > 0 && (
                        <div className="carpool-request-list">
                          {pendingRequests.map((request) => (
                            <div
                              key={request._id}
                              className="carpool-request-item"
                            >
                              <span>{request.user?.fullName || "Student"}</span>
                              <div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    decideCarpoolRequest(
                                      carpool._id,
                                      request._id,
                                      "approved",
                                    )
                                  }
                                >
                                  Accept
                                </button>
                                <button
                                  type="button"
                                  className="cancel-button"
                                  onClick={() =>
                                    decideCarpoolRequest(
                                      carpool._id,
                                      request._id,
                                      "rejected",
                                    )
                                  }
                                >
                                  Reject
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {carpool.requestStatus && (
                        <p>Request {carpool.requestStatus}</p>
                      )}
                      {!isCreator &&
                        !carpool.requestStatus &&
                        Date.parse(carpool.departureAt) > now && (
                          <button
                            type="button"
                            className="submit-button"
                            onClick={() => requestCarpoolJoin(carpool._id)}
                            disabled={
                              carpool.approvedSeatCount >=
                              carpool.seatsAvailable
                            }
                          >
                            {carpool.approvedSeatCount >= carpool.seatsAvailable
                              ? "Full"
                              : "Request to join →"}
                          </button>
                        )}

                      {isCreator && (
                        <div className="carpool-actions">
                          <button
                            type="button"
                            className="secondary-action"
                            onClick={() => startEditCarpool(carpool)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="cancel-button"
                            onClick={() => cancelCarpool(carpool._id)}
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
          {user && (
            <section className="my-carpools">
              <h3>Your ride requests</h3>
              <p role="status">
                {
                  riding.items.filter((ride) => ride.status === "Cancelled")
                    .length
                }{" "}
                cancelled rides on this page
              </p>
              <button
                type="button"
                onClick={() => {
                  loadMyCarpools();
                  trips.load();
                }}
              >
                Refresh rides
              </button>
              <Pager feed={riding} />
              {riding.items.map((ride) => (
                <article className="carpool-card" key={ride._id}>
                  <p>
                    {ride.area} · {ride.journeyType} ·{" "}
                    {ride.journeyDate.slice(0, 10)} {ride.departureTime} PKT
                  </p>
                  <strong>
                    {ride.status === "Cancelled"
                      ? "Cancelled by driver"
                      : ride.requestStatus}
                  </strong>
                  <Safety request={request} kind="ride" resource={ride._id} />
                  {ride.requestStatus === "approved" &&
                    ride.status !== "Cancelled" &&
                    ride.startingLocation && <TripCopy ride={ride} />}
                  {ride.startingLocation && (
                    <p>
                      {ride.creator?.fullName} · {ride.startingLocation} →{" "}
                      {ride.destination} · {ride.notes}
                    </p>
                  )}
                  {ride.status !== "Cancelled" &&
                    Date.parse(ride.departureAt) > now && (
                      <button type="button" onClick={() => withdraw(ride._id)}>
                        Withdraw request
                      </button>
                    )}
                </article>
              ))}
            </section>
          )}
          {user && (
            <div className="my-carpools">
              <h3>Your carpools</h3>
              <Pager feed={driving} />
              <div className="carpool-grid">
                {myCarpools.map((carpool) => (
                  <article key={carpool._id} className="carpool-card mini">
                    <span className="category-pill">{carpool.journeyType}</span>
                    <p>
                      {carpool.startingLocation} → {carpool.destination}
                    </p>
                    <p>
                      {carpool.journeyDate.slice(0, 10)} ·{" "}
                      {carpool.departureTime}
                    </p>
                    <p>
                      {carpool.transportType} · {carpool.passengerPreference}
                    </p>
                    <p>{carpool.status}</p>
                    {carpool.requests.map((entry) => (
                      <p key={entry._id}>
                        {entry.user?.fullName} · {entry.status}
                        {entry.user && (
                          <Safety
                            request={request}
                            kind="rider"
                            resource={carpool._id}
                            member={entry.user._id}
                          />
                        )}
                        {entry.status === "pending" &&
                          carpool.status !== "Cancelled" &&
                          Date.parse(carpool.departureAt) > now && (
                            <>
                              <button
                                onClick={() =>
                                  decideCarpoolRequest(
                                    carpool._id,
                                    entry._id,
                                    "approved",
                                  )
                                }
                              >
                                Accept
                              </button>
                              <button
                                onClick={() =>
                                  decideCarpoolRequest(
                                    carpool._id,
                                    entry._id,
                                    "rejected",
                                  )
                                }
                              >
                                Reject
                              </button>
                            </>
                          )}
                      </p>
                    ))}
                    {(carpool.requests || []).length > 0 && (
                      <p>
                        {
                          (carpool.requests || []).filter(
                            (request) => request.status === "pending",
                          ).length
                        }{" "}
                        pending requests
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
      {editingCarpool && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setEditingCarpool(null);
            }
          }}
        >
          <section
            className="session-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-carpool-heading"
          >
            <div className="modal-heading">
              <div>
                <p className="eyebrow">CAMPUS CARPOOL</p>
                <h2 id="edit-carpool-heading">Edit Carpool</h2>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={() => setEditingCarpool(null)}
              >
                ✕
              </button>
            </div>

            <form className="edit-session-form" onSubmit={saveEditedCarpool}>
              <label>
                Starting location
                <input
                  name="startingLocation"
                  value={carpoolForm.startingLocation}
                  onChange={updateCarpoolForm}
                  required
                />
              </label>

              <label>
                Destination
                <input
                  name="destination"
                  value={carpoolForm.destination}
                  onChange={updateCarpoolForm}
                  required
                />
              </label>

              <label>
                Stops
                <input
                  name="stops"
                  value={carpoolForm.stops}
                  onChange={updateCarpoolForm}
                />
              </label>

              <label>
                Date
                <input
                  type="date"
                  name="journeyDate"
                  value={carpoolForm.journeyDate}
                  onChange={updateCarpoolForm}
                  required
                />
              </label>

              <label>
                Time
                <input
                  type="time"
                  name="departureTime"
                  value={carpoolForm.departureTime}
                  onChange={updateCarpoolForm}
                  required
                />
              </label>

              <label>
                Transport type
                <select
                  name="transportType"
                  value={carpoolForm.transportType}
                  onChange={updateCarpoolForm}
                >
                  <option value="Bike">Bike</option>
                  <option value="Car">Car</option>
                  <option value="Split InDrive">Split InDrive</option>
                </select>
              </label>

              {carpoolForm.transportType === "Car" && (
                <label>
                  Seats available
                  <input
                    type="number"
                    name="seatsAvailable"
                    min="1"
                    value={carpoolForm.seatsAvailable}
                    onChange={updateCarpoolForm}
                    required
                  />
                </label>
              )}

              <label>
                Fare option
                <select
                  name="fareType"
                  value={carpoolForm.fareType}
                  onChange={updateCarpoolForm}
                >
                  <option value="Set Fare">Set Fare</option>
                  <option value="Decide in Person">Decide in Person</option>
                </select>
              </label>

              {carpoolForm.fareType === "Set Fare" && (
                <label>
                  Fare amount
                  <input
                    type="number"
                    name="fareAmount"
                    min="0"
                    value={carpoolForm.fareAmount}
                    onChange={updateCarpoolForm}
                    required
                  />
                </label>
              )}

              <label>
                Passenger preference
                <select
                  name="passengerPreference"
                  value={carpoolForm.passengerPreference}
                  onChange={updateCarpoolForm}
                >
                  <option value="Anyone">Anyone</option>
                  <option value="Girls Only">Girls Only</option>
                </select>
              </label>

              <label>
                Notes
                <textarea
                  name="notes"
                  value={carpoolForm.notes}
                  onChange={updateCarpoolForm}
                />
              </label>

              <div className="modal-actions">
                <button
                  type="button"
                  className="modal-secondary-button"
                  onClick={() => setEditingCarpool(null)}
                >
                  Discard
                </button>
                <button type="submit" className="submit-button">
                  Save Carpool
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

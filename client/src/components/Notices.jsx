export default function Notices({ success, error }) {
  return (
    <>
      {" "}
      {success && (
        <p role="status" className="success-message">
          {success}
        </p>
      )}
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
    </>
  );
}

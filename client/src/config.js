export const API_BASE_URL = import.meta.env.PROD
  ? import.meta.env.VITE_PUBLIC_API_ORIGIN || ""
  : import.meta.env.VITE_API_URL?.trim().replace(/\/$/, "") || "http://localhost:5000";

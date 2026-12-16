import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const origin = loadEnv(mode, ".", "VITE_").VITE_PUBLIC_API_ORIGIN;
  if (
    origin &&
    (!origin.startsWith("https://") || new URL(origin).origin !== origin)
  )
    throw Error("VITE_PUBLIC_API_ORIGIN must be a bare HTTPS origin");
  return { plugins: [react()] };
});

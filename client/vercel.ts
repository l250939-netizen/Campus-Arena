// Keep API calls on the frontend origin so Strict auth cookies stay first-party.
const origin = process.env.BETA_API_ORIGIN;
if (!origin || !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin))
  throw Error("Set BETA_API_ORIGIN to the HTTPS Render service origin");
if (process.env.VITE_PUBLIC_API_ORIGIN)
  throw Error("Leave VITE_PUBLIC_API_ORIGIN empty when using the proxy");

export const config = {
  git: { deploymentEnabled: false },
  framework: "vite",
  buildCommand: "npm run build",
  outputDirectory: "dist",
  headers: [
    {
      source: "/(.*)",
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
        {
          key: "Content-Security-Policy",
          value:
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; connect-src 'self'",
        },
      ],
    },
  ],
  rewrites: [
    { source: "/api", destination: origin + "/api" },
    { source: "/api/:path*", destination: origin + "/api/:path*" },
    { source: "/verify-email", destination: "/index.html" },
    { source: "/verify-email-result", destination: "/index.html" },
    { source: "/reset-password", destination: "/index.html" },
  ],
};

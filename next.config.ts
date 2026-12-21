import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The BUX transaction export is uploaded through a server action.
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
};

export default nextConfig;

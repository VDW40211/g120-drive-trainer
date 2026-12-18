import type { NextConfig } from "next";

// GitHub Pages serves the site under a sub-path (https://<user>.github.io/<repo>/).
// CI passes GITHUB_PAGES_BASEPATH=/<repo-name> at build time; locally it stays empty
// so `npm run dev` and `npm run start` keep working from the root path.
const pagesBasePath = process.env.GITHUB_PAGES_BASEPATH || "";

const nextConfig: NextConfig = {
  output: "export",
  basePath: pagesBasePath || undefined,
  assetPrefix: pagesBasePath || undefined,
  images: { unoptimized: true },
  trailingSlash: true,
};

export default nextConfig;

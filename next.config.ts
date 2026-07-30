import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * Both of these read data files from their own package directory at run
   * time — pdfkit loads Helvetica.afm and the rest of its font metrics,
   * exceljs loads XML templates. Bundling rewrites `__dirname`, the lookup
   * lands somewhere that does not exist, and the failure shows up only when a
   * real export runs: `ENOENT ... pdfkit/js/data/Helvetica.afm`.
   *
   * Left external they are required from node_modules as ordinary CommonJS,
   * which is what they expect.
   */
  serverExternalPackages: ["pdfkit", "exceljs"],
};

export default nextConfig;

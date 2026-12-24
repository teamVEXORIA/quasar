import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.resolve(process.cwd()),
  serverExternalPackages: ["@electric-sql/pglite", "pg", "@react-pdf/renderer", "exceljs"],
};

export default nextConfig;

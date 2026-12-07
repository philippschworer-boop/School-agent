import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // IMAP, MIME parsing and SMTP need real Node; keep them out of the bundle.
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer", "unpdf", "web-push"],
};

export default nextConfig;

import nodemailer from "nodemailer";
import type { Config } from "./config.ts";

export async function sendDigestEmail(smtp: NonNullable<Config["smtp"]>, subject: string, text: string): Promise<void> {
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: { user: smtp.user, pass: smtp.password },
  });
  await transport.sendMail({ from: smtp.from, to: smtp.to, subject, text });
}

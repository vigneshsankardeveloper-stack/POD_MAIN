import nodemailer, { type Transporter } from "nodemailer";
import sgMail from "@sendgrid/mail";

import { credential, onCredentialsChange } from "../services/credentials";

// Keys come from Admin Config > API Keys, else .env. A change on that page makes the next email build a new transport.
let transporter: Transporter | undefined;
onCredentialsChange(() => { transporter = undefined; });
const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: credential("SMTP_HOST"),
      port: Number(credential("SMTP_PORT")) || 587,
      auth: { user: credential("SMTP_USER"), pass: credential("SMTP_PASSWORD") },
    });
  }
  return transporter;
};

// SMTP (nodemailer) by default; SendGrid only in production when it has an API key.
const sendEmail = async ({ to, subject, html, text }: { to: string; subject: string; html: string; text?: string }) => {
  const sendgridKey = credential("SENDGRID_API_KEY");
  if (process.env.SERVER_NAME === "production" && sendgridKey) {
    const from = credential("SENDGRID_API_NO_REPLY_EMAILS");
    if (!from) throw new Error("SENDGRID_API_NO_REPLY_EMAILS is not set (Admin Config > API Keys, or .env)");
    sgMail.setApiKey(sendgridKey);
    return sgMail.send({
      to,
      from,
      subject,
      html,
      text,
    });
  }

  const from = `"${process.env.APPLICATION_NAME || "POD"}" <${credential("SMTP_USER")}>`;
  return getTransporter().sendMail({ from, to, subject, html, text });
};

export { sendEmail };

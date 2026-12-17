const nodemailer = require("nodemailer");
const sgMail = require("@sendgrid/mail");

let transporter;
const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    });
  }
  return transporter;
};

// SMTP (nodemailer) by default; SendGrid only in production when SENDGRID_API_KEY is set.
const sendEmail = async ({ to, subject, html, text }) => {
  if (process.env.SERVER_NAME === "production" && process.env.SENDGRID_API_KEY) {
    sgMail.setApiKey(process.env.SENDGRID_API_KEY);
    return sgMail.send({
      to,
      from: process.env.SENDGRID_API_NO_REPLY_EMAILS,
      subject,
      html,
      text,
    });
  }

  const from = `"${process.env.APPLICATION_NAME || "POD"}" <${process.env.SMTP_USER}>`;
  return getTransporter().sendMail({ from, to, subject, html, text });
};

module.exports = { sendEmail };

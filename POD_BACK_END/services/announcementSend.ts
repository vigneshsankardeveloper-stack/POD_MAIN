// Send an announcement to customers by email and/or WhatsApp (Content > Announcements > Send).
// Recipients: every customer not blocked or anonymised with an email address (email) or phone number (WhatsApp).
// Each message is a message_log row (announcementSendId = announcement_sends.announcementSendId): queued, then sent, failed or skipped, with the
// reason. Delivery runs in the background after the request returns; the page polls the send's counts.
// Placeholders in the subject and texts: {name} (the customer's first name, or "there") and {coupon}.
import type { Sequelize } from "sequelize";
import { Op } from "sequelize";
import { pod } from "../models/pod";
import { getSettings } from "./platform";
import { sendEmail } from "../utils/sendEmail";
import { sendWhatsApp, whatsappBlocked } from "./whatsapp";

export type Channel = "email" | "whatsapp";
export interface SendContent { channels: Channel[]; emailSubject?: string; emailBody?: string; whatsappBody?: string }

const storeName = () => process.env.APPLICATION_NAME || "Our store";
const firstName = (name?: string | null) => String(name || "").trim().split(/\s+/)[0] || "there";
const fill = (text: string, name: string | null | undefined, coupon: string | null | undefined) =>
  text.replaceAll("{name}", firstName(name)).replaceAll("{coupon}", coupon || "");
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

// The email as customers get it: plain, mobile-friendly HTML (inline styles, as email clients need), and a text copy.
export const renderEmail = (subject: string, body: string, coupon: string | null | undefined, name?: string | null) => {
  const filledBody = fill(body, name, coupon);
  const paragraphs = filledBody.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;line-height:1.6">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("");
  const couponBlock = coupon
    ? `<div style="margin:18px 0;padding:14px;border:1px dashed #2e4d36;border-radius:10px;text-align:center"><div style="font-size:12px;color:#6b7268;letter-spacing:.08em;text-transform:uppercase">Use code</div><div style="font-size:22px;font-weight:700;letter-spacing:.12em;color:#2e4d36">${escapeHtml(coupon)}</div></div>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f7f5f0;font-family:Arial,Helvetica,sans-serif;color:#1f2a22">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
<div style="font-size:18px;font-weight:700;letter-spacing:.14em;color:#2e4d36;text-align:center;margin-bottom:18px">${escapeHtml(storeName().toUpperCase())}</div>
<div style="background:#ffffff;border:1px solid #ece7dd;border-radius:14px;padding:24px">${paragraphs}${couponBlock}</div>
<div style="font-size:12px;color:#6b7268;text-align:center;margin-top:16px">You are receiving this because you shop with ${escapeHtml(storeName())}.</div>
</div></body></html>`;
  const text = `${filledBody}${coupon ? `\n\nUse code: ${coupon}` : ""}\n\n${storeName()}`;
  return { subject: fill(subject, name, coupon), html, text };
};
export const renderWhatsApp = (body: string, coupon: string | null | undefined, name?: string | null) => fill(body, name, coupon);

const audienceWhere = { status: "active", anonymisedAt: null };
export const audienceCounts = async (sequelize: Sequelize) => {
  const m = pod(sequelize);
  const [email, whatsapp] = await Promise.all([
    m.Customer.count({ where: { ...audienceWhere, email: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }] } } }),
    m.Customer.count({ where: { ...audienceWhere, phone: { [Op.ne]: null } } }),
  ]);
  return { email, whatsapp };
};

// Creates the send and one queued message per customer and channel; delivery continues in the background.
export const startSend = async (sequelize: Sequelize, announcement: any, content: SendContent, userId: number | null) => {
  const m = pod(sequelize);
  const customers = await m.Customer.findAll({ where: audienceWhere, attributes: ["customerId", "name", "email", "phone"], raw: true });
  const send = await m.AnnouncementSend.create({
    announcementId: announcement.announcementId, channels: content.channels, status: "sending", createdBy: userId,
    emailSubject: content.channels.includes("email") ? content.emailSubject : null,
    emailBody: content.channels.includes("email") ? content.emailBody : null,
    whatsappBody: content.channels.includes("whatsapp") ? content.whatsappBody : null,
  });
  const rows: any[] = [];
  for (const c of customers) {
    if (content.channels.includes("email") && c.email) rows.push({ channel: "email", destination: c.email, customer: c });
    if (content.channels.includes("whatsapp") && c.phone) rows.push({ channel: "whatsapp", destination: c.phone, customer: c });
  }
  const created = rows.length
    ? await m.MessageLog.bulkCreate(rows.map((r) => ({ recipientType: "customer", recipientId: r.customer.customerId, channel: r.channel, template: "announcement", payload: { announcementId: announcement.announcementId }, status: "queued", announcementSendId: send.announcementSendId, destination: r.destination })))
    : [];
  await send.update({ total: created.length, ...(created.length ? {} : { status: "done", finishedAt: new Date() }) });
  if (created.length) {
    const byCustomer = new Map(customers.map((c) => [c.customerId, c]));
    deliver(sequelize, send.announcementSendId, announcement.couponCode, content, byCustomer).catch((error) => console.error(`Announcement send ${send.announcementSendId} stopped:`, error));
  }
  return send;
};

const deliver = async (sequelize: Sequelize, sendId: number, coupon: string | null, content: SendContent, customers: Map<number, any>) => {
  const m = pod(sequelize);
  const settings = await getSettings(sequelize);
  const blocked = whatsappBlocked(Boolean(settings.get("messaging.whatsappEnabled")));
  const tally = { sent: 0, failed: 0, skipped: 0 };
  const logs = await m.MessageLog.findAll({ where: { announcementSendId: sendId, status: "queued" }, order: [["messageLogId", "ASC"]] });
  for (const log of logs) {
    const customer = customers.get(log.recipientId);
    try {
      if (log.channel === "whatsapp") {
        if (blocked) {
          await log.update({ status: "skipped", error: blocked });
          tally.skipped += 1;
          continue;
        }
        const { id } = await sendWhatsApp({ to: log.destination, body: renderWhatsApp(content.whatsappBody || "", coupon, customer?.name) });
        await log.update({ status: "sent", providerMessageId: id.slice(0, 80) || null, sentAt: new Date() });
      } else {
        const email = renderEmail(content.emailSubject || "", content.emailBody || "", coupon, customer?.name);
        const result: any = await sendEmail({ to: log.destination, subject: email.subject, html: email.html, text: email.text });
        const providerId = result?.messageId || result?.[0]?.headers?.["x-message-id"] || null;
        await log.update({ status: "sent", providerMessageId: providerId ? String(providerId).slice(0, 80) : null, sentAt: new Date() });
      }
      tally.sent += 1;
    } catch (error: any) {
      await log.update({ status: "failed", error: String(error?.message || error).slice(0, 300) });
      tally.failed += 1;
    }
    // Keep the counts current for the page (every 10 messages and at the end).
    if ((tally.sent + tally.failed + tally.skipped) % 10 === 0) await m.AnnouncementSend.update(tally, { where: { announcementSendId: sendId } });
  }
  await m.AnnouncementSend.update({ ...tally, status: "done", finishedAt: new Date() }, { where: { announcementSendId: sendId } });
};

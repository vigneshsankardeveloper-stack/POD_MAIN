// Content > Announcements > Send: write the email and WhatsApp message for an announcement, preview them, send them to
// customers, and read each send's per-customer log (services/announcementSend.ts). Guarded by the Announcements menu.
import express from "express";
import { Op } from "sequelize";
import { authenticateToken, requireMenu } from "../../middlewares/verification";
import { pod } from "../../models/pod";
import { getSettings, handle, need, writeAudit } from "../../services/platform";
import { audienceCounts, renderEmail, renderWhatsApp, startSend, type Channel, type SendContent } from "../../services/announcementSend";
import { TWILIO_VARIABLES, twilioReady } from "../../services/whatsapp";

const router = express.Router();
const MENU = "/cms/announcements";
router.use(["/cms/announcements/:id/messaging", "/cms/announcements/:id/preview", "/cms/announcements/:id/send", "/announcement-sends"], authenticateToken());

const findAnnouncement = async (req: any) => {
  const announcement = await pod(req.sequelize).Announcement.findOne({ where: { announcementId: Number(req.params.id) || 0, isRemoved: false }, raw: true });
  need(announcement, "Announcement not found", 404);
  return announcement;
};
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const contentOf = (body: any): SendContent => ({
  channels: (Array.isArray(body.channels) ? body.channels : []).filter((c: string): c is Channel => c === "email" || c === "whatsapp"),
  emailSubject: text(body.emailSubject),
  emailBody: text(body.emailBody),
  whatsappBody: text(body.whatsappBody),
});
const contentError = (c: SendContent, forSending: boolean) => {
  if (forSending && !c.channels.length) return "Choose email, WhatsApp or both";
  if (c.channels.includes("email") || !forSending) {
    if (forSending && !c.emailSubject) return "The email needs a subject";
    if ((c.emailSubject || "").length > 150) return "Email subject is too long (150 characters at most)";
    if (forSending && c.channels.includes("email") && !c.emailBody) return "The email needs a message";
    if ((c.emailBody || "").length > 5000) return "Email message is too long (5,000 characters at most)";
  }
  if (forSending && c.channels.includes("whatsapp") && !c.whatsappBody) return "The WhatsApp message needs text";
  if ((c.whatsappBody || "").length > 1000) return "WhatsApp message is too long (1,000 characters at most)";
  return null;
};

// Everything the Send page needs: the announcement, how many customers each channel reaches, WhatsApp's state and
// the earlier sends of this announcement.
router.get("/cms/announcements/:id/messaging", requireMenu(MENU, "read"), handle(async (req) => {
  const announcement = await findAnnouncement(req);
  const settings = await getSettings(req.sequelize);
  const sends = await pod(req.sequelize).AnnouncementSend.findAll({ where: { announcementId: announcement.announcementId }, order: [["announcementSendId", "DESC"]], raw: true });
  return {
    data: {
      announcement,
      audience: await audienceCounts(req.sequelize),
      whatsapp: { enabled: Boolean(settings.get("messaging.whatsappEnabled")), ready: twilioReady(), needs: TWILIO_VARIABLES },
      sends,
    },
  };
}));

// The email (HTML) and WhatsApp text as a customer named Priya would get them.
router.post("/cms/announcements/:id/preview", requireMenu(MENU, "read"), handle(async (req) => {
  const announcement = await findAnnouncement(req);
  const content = contentOf(req.body);
  const error = contentError(content, false);
  need(!error, error);
  return { data: { email: renderEmail(content.emailSubject || "", content.emailBody || "", announcement.couponCode, "Priya"), whatsapp: renderWhatsApp(content.whatsappBody || "", announcement.couponCode, "Priya") } };
}));

router.post("/cms/announcements/:id/send", requireMenu(MENU, "write"), handle(async (req) => {
  const announcement = await findAnnouncement(req);
  const content = contentOf(req.body);
  const error = contentError(content, true);
  need(!error, error);
  const running = await pod(req.sequelize).AnnouncementSend.count({ where: { announcementId: announcement.announcementId, status: "sending" } });
  need(!running, "This announcement is still being sent. Wait for it to finish.");
  const send = await startSend(req.sequelize, announcement, content, req.user.userId);
  await writeAudit(req, "send", "Announcement", announcement.announcementId, null, { announcementSendId: send.announcementSendId, channels: content.channels, recipients: send.total, emailSubject: content.emailSubject || null });
  return { status: 201, message: send.total ? `Sending to ${send.total} message${send.total === 1 ? "" : "s"}` : "No customers to send to", data: send };
}));

// One send's counts (the page polls this while it is sending).
router.get("/announcement-sends/:sendId", requireMenu(MENU, "read"), handle(async (req) => {
  const send = await pod(req.sequelize).AnnouncementSend.findByPk(Number(req.params.sendId) || 0, { raw: true });
  need(send, "Send not found", 404);
  return { data: send };
}));

// One send's log: a row per customer and channel. ?status=&channel= filter.
router.get("/announcement-sends/:sendId/log", requireMenu(MENU, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const where: Record<string, any> = { announcementSendId: Number(req.params.sendId) || 0 };
  if (req.query.status) where.status = String(req.query.status);
  if (req.query.channel) where.channel = String(req.query.channel);
  const rows = await m.MessageLog.findAll({ where, order: [["messageLogId", "ASC"]], limit: 5000, raw: true });
  const customers = await m.Customer.findAll({ where: { customerId: { [Op.in]: [...new Set(rows.map((r) => r.recipientId).filter(Boolean))] } }, attributes: ["customerId", "name"], raw: true });
  const nameOf = new Map(customers.map((c) => [c.customerId, c.name]));
  return { data: rows.map((r) => ({ messageLogId: r.messageLogId, customerId: r.recipientId, customer: nameOf.get(r.recipientId) || "", channel: r.channel, destination: r.destination, status: r.status, error: r.error, sentAt: r.sentAt, createdAt: r.createdAt, providerMessageId: r.providerMessageId })) };
}));

export default router;

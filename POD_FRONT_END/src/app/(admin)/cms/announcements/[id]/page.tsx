"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { readable, when, StatusChip } from "@/lib/format";
import Icon from "@/components/Icon";
import Loader from "@/components/Loader";
import FormField, { describedBy } from "@/components/FormField";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";
import PageIcon from "@/components/PageIcon";

// Content > Announcements > Send: write the email and WhatsApp message for one announcement, preview both as a
// customer would get them, send to every customer with an email / phone, and read each send's per-customer log.
type Channel = "email" | "whatsapp";
interface Send { announcementSendId: number; channels: Channel[]; emailSubject: string | null; status: "sending" | "done"; total: number; sent: number; failed: number; skipped: number; createdAt: string; finishedAt: string | null }
interface Messaging {
  announcement: { announcementId: number; text: string; couponCode: string | null };
  audience: { email: number; whatsapp: number };
  whatsapp: { enabled: boolean; ready: boolean; needs: string[] };
  sends: Send[];
}
interface LogRow { messageLogId: number; customer: string; channel: Channel; destination: string | null; status: string; error: string | null; sentAt: string | null; createdAt: string }

const CHANNEL_LABEL: Record<Channel, string> = { email: "Email", whatsapp: "WhatsApp" };
const plural = (n: number, word: string) => `${n.toLocaleString("en-IN")} ${word}${n === 1 ? "" : "s"}`;

// First draft of each message, from the announcement text and its coupon.
const draftFrom = (a: Messaging["announcement"]) => ({
  emailSubject: a.text.slice(0, 150),
  emailBody: `Hi {name},\n\n${a.text}${a.couponCode ? "\n\nUse code {coupon} at checkout." : ""}\n\nHappy shopping!`,
  whatsappBody: `Hi {name}! ${a.text}${a.couponCode ? " Use code {coupon} at checkout." : ""}`,
});

function SendLog({ send }: { send: Send }) {
  const toast = useToast();
  const [rows, setRows] = useState<LogRow[] | null>(null);
  const [status, setStatus] = useState("");
  const [channel, setChannel] = useState("");
  useEffect(() => {
    let live = true;
    const q = new URLSearchParams({ ...(status && { status }), ...(channel && { channel }) }).toString();
    api<LogRow[]>(`/admin/announcement-sends/${send.announcementSendId}/log${q ? `?${q}` : ""}`)
      .then((r) => live && setRows(r.data))
      .catch((err) => live && toast.error("Could not load the send log", err.message));
    return () => { live = false; };
    // Reload as the counts move while the send is running.
  }, [send.announcementSendId, send.sent, send.failed, send.skipped, status, channel, toast]);

  return (
    <div className="ann-log">
      <div className="row-actions ann-log-filters">
        <select className="filter-select" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {["queued", "sent", "failed", "skipped"].map((s) => <option key={s} value={s}>{readable(s)}</option>)}
        </select>
        <select className="filter-select" aria-label="Filter by channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
          <option value="">Both channels</option>
          {send.channels.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}
        </select>
      </div>
      {!rows ? <Loader size={32} /> : !rows.length ? <p className="muted">No messages match.</p> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Customer</th><th>Channel</th><th>Sent to</th><th>Status</th><th>Reason</th><th>Time</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.messageLogId}>
                  <td>{r.customer || "—"}</td>
                  <td>{CHANNEL_LABEL[r.channel] || r.channel}</td>
                  <td className="mono">{r.destination || "—"}</td>
                  <td><StatusChip value={r.status} /></td>
                  <td className="ann-reason">{r.error || "—"}</td>
                  <td>{when(r.sentAt || r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length >= 5000 && <p className="muted">Showing the first 5,000 messages. Use the filters to narrow it down.</p>}
        </div>
      )}
    </div>
  );
}

export default function AnnouncementSendPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { menuFor } = useSession();
  const canSend = Boolean(menuFor("/cms/announcements")?.isWritable);

  const [data, setData] = useState<Messaging | null>(null);
  const [loadError, setLoadError] = useState("");
  const [channels, setChannels] = useState<Channel[]>(["email"]);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [whatsappBody, setWhatsappBody] = useState("");
  const [preview, setPreview] = useState<{ email: { subject: string; html: string }; whatsapp: string } | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [sending, setSending] = useState(false);
  const [openLog, setOpenLog] = useState<number | null>(null);
  const drafted = useRef(false);

  const load = useCallback(async () => {
    try {
      const r = await api<Messaging>(`/admin/cms/announcements/${id}/messaging`);
      setData(r.data);
      if (!drafted.current) {
        drafted.current = true;
        const d = draftFrom(r.data.announcement);
        setEmailSubject(d.emailSubject);
        setEmailBody(d.emailBody);
        setWhatsappBody(d.whatsappBody);
      }
    } catch (err) {
      setLoadError(err.message);
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  // Poll while a send is running.
  const running = data?.sends.some((s) => s.status === "sending");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [running, load]);

  // Live preview, a moment after typing stops.
  useEffect(() => {
    if (!data) return;
    const t = setTimeout(async () => {
      try {
        const r = await api(`/admin/cms/announcements/${id}/preview`, { method: "POST", body: { emailSubject, emailBody, whatsappBody } });
        setPreview(r.data);
        setPreviewError("");
      } catch (err) {
        setPreviewError(err.message);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [data, id, emailSubject, emailBody, whatsappBody]);

  if (loadError) return <section><p className="alert alert-warning">{loadError}</p></section>;
  if (!data) return <Loader />;

  const { announcement, audience, whatsapp } = data;
  const waOn = whatsapp.enabled && whatsapp.ready;
  const toggle = (c: Channel) => setChannels((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));
  const reach = (channels.includes("email") ? audience.email : 0) + (channels.includes("whatsapp") ? audience.whatsapp : 0);
  const missing =
    !channels.length ? "Choose email, WhatsApp or both" :
    channels.includes("email") && !emailSubject.trim() ? "The email needs a subject" :
    channels.includes("email") && !emailBody.trim() ? "The email needs a message" :
    channels.includes("whatsapp") && !whatsappBody.trim() ? "The WhatsApp message needs text" : "";

  const send = async () => {
    if (missing || sending || running) return;
    const parts = [
      channels.includes("email") && `an email to ${plural(audience.email, "customer")}`,
      channels.includes("whatsapp") && (waOn ? `a WhatsApp message to ${plural(audience.whatsapp, "customer")}` : `WhatsApp to ${plural(audience.whatsapp, "customer")}, logged as skipped because WhatsApp is turned off`),
    ].filter(Boolean);
    const sure = await toast.confirm({ title: "Send to customers?", message: `This sends ${parts.join(" and ")}. It can't be undone.`, confirmLabel: "Send now" });
    if (!sure) return;
    setSending(true);
    try {
      const r = await api<Send>(`/admin/cms/announcements/${id}/send`, { method: "POST", body: { channels, emailSubject, emailBody, whatsappBody } });
      toast.success(r.message || "Sending");
      setOpenLog(r.data.announcementSendId);
      await load();
    } catch (err) {
      toast.error("Could not send", err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <section>
      <header className="page-header">
        <div>
          <PageIcon />
          <h1>Send announcement</h1>
          <p className="muted">
            “{announcement.text}”{announcement.couponCode && <> · Coupon <span className="mono">{announcement.couponCode}</span></>}
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-pill btn-icon" onClick={() => router.push("/cms/announcements")}>
          <Icon name="chevron" size={17} strokeWidth={1.8} />
          Announcements
        </button>
      </header>

      <div className="ann-grid">
        <div>
          <section className="form-section">
            <h3 className="section-title"><Icon name="users" size={19} strokeWidth={1.6} /><span>Channels</span></h3>
            <p className="muted ann-note">Goes to every active customer with an email address or phone number. Blocked and deleted customers are left out.</p>
            <div className="ann-channels">
              <label className={`ann-channel${channels.includes("email") ? " on" : ""}`}>
                <input type="checkbox" checked={channels.includes("email")} onChange={() => toggle("email")} />
                <Icon name="mail" size={18} strokeWidth={1.6} />
                <span><strong>Email</strong><small>{plural(audience.email, "customer")}</small></span>
              </label>
              <label className={`ann-channel${channels.includes("whatsapp") ? " on" : ""}`}>
                <input type="checkbox" checked={channels.includes("whatsapp")} onChange={() => toggle("whatsapp")} />
                <Icon name="phone" size={18} strokeWidth={1.6} />
                <span><strong>WhatsApp</strong><small>{plural(audience.whatsapp, "customer")}{!waOn && " · turned off"}</small></span>
              </label>
            </div>
            {!waOn && (
              <p className="alert alert-warning ann-note">
                <Icon name="info" size={16} strokeWidth={1.8} />
                <span>
                  WhatsApp sending (Twilio) is turned off{!whatsapp.ready && <>, and Twilio isn’t set up: add {whatsapp.needs.map((n, i) => <span key={n}>{i ? ", " : ""}<span className="mono">{n}</span></span>)} in Admin Config › API Keys</>}
                  {!whatsapp.enabled && <>. Turn it on with the <span className="mono">messaging.whatsappEnabled</span> setting</>}. Until then, WhatsApp messages are logged as skipped and nothing is sent.
                </span>
              </p>
            )}
          </section>

          <section className="form-section">
            <h3 className="section-title"><Icon name="mail" size={19} strokeWidth={1.6} /><span>Email</span></h3>
            <div className="ann-fields">
              <FormField id="ann-subject" label="Subject" required={channels.includes("email")} icon="tag">
                <input id="ann-subject" value={emailSubject} maxLength={150} onChange={(e) => setEmailSubject(e.target.value)} />
              </FormField>
              <FormField id="ann-email-body" label="Message" required={channels.includes("email")} icon="edit" hint="{name} becomes the customer's first name, {coupon} the coupon code. A blank line starts a new paragraph.">
                <textarea id="ann-email-body" rows={8} value={emailBody} maxLength={5000} aria-describedby={describedBy("ann-email-body", null, "hint")} onChange={(e) => setEmailBody(e.target.value)} />
              </FormField>
            </div>
          </section>

          <section className="form-section">
            <h3 className="section-title"><Icon name="phone" size={19} strokeWidth={1.6} /><span>WhatsApp</span></h3>
            <div className="ann-fields">
              <FormField id="ann-wa-body" label="Message" required={channels.includes("whatsapp")} icon="edit" hint={`{name} and {coupon} work here too. ${whatsappBody.length} / 1000 characters.`}>
                <textarea id="ann-wa-body" rows={4} value={whatsappBody} maxLength={1000} aria-describedby={describedBy("ann-wa-body", null, "hint")} onChange={(e) => setWhatsappBody(e.target.value)} />
              </FormField>
            </div>
          </section>

          {canSend && (
            <div className="ann-send-bar">
              <span className="muted">{missing || (running ? "A send is still running." : `${plural(reach, "message")} will go out.`)}</span>
              <button type="button" className="btn btn-primary btn-pill btn-icon" disabled={Boolean(missing) || sending || running} onClick={send}>
                <Icon name="check" size={17} strokeWidth={1.8} />
                {sending ? "Starting…" : "Send to customers"}
              </button>
            </div>
          )}
        </div>

        <aside className="ann-previews" aria-label="Previews">
          <section className="form-section">
            <h3 className="section-title"><Icon name="eye" size={19} strokeWidth={1.6} /><span>Email preview</span></h3>
            {previewError ? <p className="muted">{previewError}</p> : !preview ? <Loader size={32} /> : (
              <>
                <p className="ann-subject-line"><span className="muted">Subject:</span> {preview.email.subject || "—"}</p>
                <iframe className="ann-email-frame" title="Email preview" sandbox="" srcDoc={preview.email.html} />
              </>
            )}
          </section>
          <section className="form-section">
            <h3 className="section-title"><Icon name="eye" size={19} strokeWidth={1.6} /><span>WhatsApp preview</span></h3>
            {preview && !previewError && (
              <div className="ann-wa-chat">
                <div className="ann-wa-bubble">{preview.whatsapp || <span className="muted">Empty message</span>}</div>
              </div>
            )}
            <p className="muted ann-note">Shown for a customer named Priya.</p>
          </section>
        </aside>
      </div>

      <section className="form-section">
        <h3 className="section-title"><Icon name="list" size={19} strokeWidth={1.6} /><span>Send log</span></h3>
        {!data.sends.length ? <p className="muted">Not sent yet.</p> : (
          <ul className="ann-sends">
            {data.sends.map((s) => {
              const done = s.sent + s.failed + s.skipped;
              const open = openLog === s.announcementSendId;
              return (
                <li key={s.announcementSendId} className="ann-send">
                  <button type="button" className="ann-send-head" aria-expanded={open} onClick={() => setOpenLog(open ? null : s.announcementSendId)}>
                    <span className="ann-send-title">
                      <strong>{when(s.createdAt)}</strong>
                      <small>{s.channels.map((c) => CHANNEL_LABEL[c]).join(" + ")}{s.emailSubject && ` · ${s.emailSubject}`}</small>
                    </span>
                    <span className="ann-send-counts">
                      {s.status === "sending" ? <span className="status off">Sending {done} / {s.total}</span> : <StatusChip value="done" />}
                      <span>{s.sent.toLocaleString("en-IN")} sent</span>
                      {s.failed > 0 && <span className="ann-failed">{s.failed} failed</span>}
                      {s.skipped > 0 && <span className="muted">{s.skipped} skipped</span>}
                    </span>
                    <Icon name={open ? "chevronDown" : "chevronRight"} size={17} strokeWidth={1.8} />
                  </button>
                  {open && <SendLog send={s} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </section>
  );
}

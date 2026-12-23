// WhatsApp through Twilio's Messages API (no SDK: one HTTPS call). Turned off until the account is ready: the setting
// messaging.whatsappEnabled (Settings page) must be true, and the API Keys page (or .env) must have
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM (the sender number, e.g. +14155238886)
// and, for messages a customer did not start (outside WhatsApp's 24-hour window), an approved template:
//   TWILIO_WHATSAPP_CONTENT_SID (HX...), whose variable {{1}} receives the message text.
// Without a template the text is sent as a plain Body, which WhatsApp only delivers inside the 24-hour window.
import { credential } from "./credentials";

export const TWILIO_VARIABLES = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_WHATSAPP_FROM"];
export const twilioReady = () => TWILIO_VARIABLES.every((name) => Boolean(credential(name)));

// Why WhatsApp cannot send right now, or null when it can.
export const whatsappBlocked = (enabled: boolean): string | null => {
  if (!enabled) return "WhatsApp sending is turned off (Settings: messaging.whatsappEnabled)";
  if (!twilioReady()) return `Twilio is not set up: add ${TWILIO_VARIABLES.join(", ")} on the API Keys page`;
  return null;
};

const withPrefix = (number: string) => (number.startsWith("whatsapp:") ? number : `whatsapp:${number}`);

export const sendWhatsApp = async ({ to, body }: { to: string; body: string }): Promise<{ id: string }> => {
  const sid = credential("TWILIO_ACCOUNT_SID") as string;
  const token = credential("TWILIO_AUTH_TOKEN") as string;
  const from = credential("TWILIO_WHATSAPP_FROM") as string;
  const contentSid = credential("TWILIO_WHATSAPP_CONTENT_SID");
  const form = new URLSearchParams({ From: withPrefix(from), To: withPrefix(to) });
  if (contentSid) {
    form.set("ContentSid", contentSid);
    form.set("ContentVariables", JSON.stringify({ 1: body }));
  } else {
    form.set("Body", body);
  }
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  const result: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message ? `Twilio: ${result.message}` : `Twilio answered ${response.status}`);
  return { id: String(result.sid || "") };
};

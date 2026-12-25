// Third-party API keys (Admin Config > API Keys): groups (AWS, Shiprocket ...) of variables, NAME = value, that the store
// owner creates. A variable saved there takes over from the same name in .env, so code reads keys by name:
// credential("S3_ACCESS_KEY_ID") gives the saved value, else process.env.S3_ACCESS_KEY_ID, else undefined.
// Values are stored encrypted (ENCRYPTION_SECRET), held in memory, loaded at start-up and reloaded after every change;
// code that caches a client (S3, email, AI) clears it through onCredentialsChange.
import type { Sequelize } from "sequelize";
import { pod } from "../models/pod";
import { encrypt, decrypt } from "../utils/encryptionAndDecryption";

// The variables this code reads today, listed on the page so the owner knows which names to use.
export const KNOWN_VARIABLES: { name: string; usedFor: string; secret: boolean }[] = [
  { name: "S3_ACCESS_KEY_ID", usedFor: "AWS S3: API request logs (production)", secret: true },
  { name: "S3_SECRET_ACCESS_KEY", usedFor: "AWS S3: API request logs (production)", secret: true },
  { name: "S3_REGION", usedFor: "AWS S3: API request logs (production)", secret: false },
  { name: "S3_BUCKET", usedFor: "AWS S3: API request logs (production)", secret: false },
  { name: "SENDGRID_API_KEY", usedFor: "SendGrid: email on the production server", secret: true },
  { name: "SENDGRID_API_NO_REPLY_EMAILS", usedFor: "SendGrid: the send-from address", secret: false },
  { name: "SMTP_HOST", usedFor: "SMTP: email outside production", secret: false },
  { name: "SMTP_PORT", usedFor: "SMTP: email outside production", secret: false },
  { name: "SMTP_USER", usedFor: "SMTP: email outside production", secret: false },
  { name: "SMTP_PASSWORD", usedFor: "SMTP: email outside production", secret: true },
  { name: "ANTHROPIC_API_KEY", usedFor: "Anthropic: AI suggestions for designs", secret: true },
  { name: "TWILIO_ACCOUNT_SID", usedFor: "Twilio: WhatsApp messages (turned off in Settings until ready)", secret: true },
  { name: "TWILIO_AUTH_TOKEN", usedFor: "Twilio: WhatsApp messages", secret: true },
  { name: "TWILIO_WHATSAPP_FROM", usedFor: "Twilio: the WhatsApp sender number, e.g. +14155238886", secret: false },
  { name: "TWILIO_WHATSAPP_CONTENT_SID", usedFor: "Twilio: approved template (HX...) for messages outside the 24-hour window; optional", secret: false },
];

export const NAME_PATTERN = /^[A-Z][A-Z0-9_]{0,79}$/;

let saved: Record<string, string> = {};
const listeners: (() => void)[] = [];
export const onCredentialsChange = (listener: () => void) => { listeners.push(listener); };

// Reads every variable (of groups not removed) into memory. A value that no longer decrypts (ENCRYPTION_SECRET changed)
// is skipped, so the .env value applies; the page marks it as unreadable.
export const unreadable = new Set<number>();
export const loadCredentials = async (sequelize: Sequelize) => {
  const m = pod(sequelize);
  const groups = new Set((await m.ApiKeyGroup.findAll({ where: { isRemoved: false }, attributes: ["apiKeyGroupId"], raw: true })).map((g) => g.apiKeyGroupId));
  const rows = await m.ApiKeyVariable.findAll({ where: { isRemoved: false }, raw: true });
  const next: Record<string, string> = {};
  unreadable.clear();
  for (const row of rows) {
    if (!groups.has(row.apiKeyGroupId)) continue;
    try {
      next[row.name] = String(decrypt(row.valueEnc));
    } catch {
      unreadable.add(row.apiKeyVariableId);
      console.warn(`API key ${row.name} could not be decrypted (was ENCRYPTION_SECRET changed?); using .env instead.`);
    }
  }
  saved = next;
  listeners.forEach((listener) => listener());
};

// The value to use: saved on the page, else .env, else undefined.
export const credential = (name: string): string | undefined => saved[name] ?? (process.env[name] || undefined);
export const credentialSource = (name: string): "saved" | "env" | "none" => (saved[name] !== undefined ? "saved" : process.env[name] ? "env" : "none");
export const savedValue = (name: string): string | undefined => saved[name];

// Saving needs ENCRYPTION_SECRET. Under 16 characters it still works, but the page warns. Changing it later makes the
// saved values (and COD bank details) unreadable, so they would have to be entered again.
export const canEncrypt = () => String(process.env.ENCRYPTION_SECRET || "").length >= 8;
export const weakEncryption = () => String(process.env.ENCRYPTION_SECRET || "").length < 16;
export const encryptValue = (value: string) => String(encrypt(value));

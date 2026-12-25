// Adapter interfaces for outside services (doc 06 §6.4). Only fakes exist until the owner picks vendors
// (Q21 gateway, Q22 courier, Q23 messaging). Swap an implementation here; callers do not change.
import type { PodModels } from "../models/pod";
import crypto from "crypto";

const ref = (prefix: string) => `${prefix}_${crypto.randomBytes(7).toString("hex")}`;

// PaymentProvider: createOrder, refund. Fake = sandbox that always succeeds.
const paymentProvider = {
  name: "fake",
  async createOrder({ amount }: { amount: number; orderId: number }) {
    return { gatewayOrderId: ref("order"), amount };
  },
  async refund({ amount }: { amount: number; [detail: string]: unknown }) {
    return { gatewayRefundId: ref("rfnd"), amount, status: "processed" };
  },
};

// CourierProvider: createShipment (AWB + label), cancel, reverse pickup. Fake = instant AWB.
const courierProvider = {
  name: "fake-courier",
  async createShipment({ codAmount }: { codAmount: number; [detail: string]: unknown }) {
    const eta = new Date(Date.now() + 5 * 86400000);
    return { courier: "FakeCourier", awb: `FK${Date.now()}${crypto.randomInt(100, 999)}`, labelKey: null, codAmount, eta: eta.toISOString().slice(0, 10) };
  },
  async updateCodAmount(_shipment: Record<string, unknown>) {
    return { ok: true };
  },
  async createReversePickup(_pickup?: Record<string, unknown>) {
    return { courier: "FakeCourier", awb: `FR${Date.now()}${crypto.randomInt(100, 999)}` };
  },
};

interface Message {
  recipientType: string;
  recipientId?: number | null;
  channel: string;
  template: string;
  payload: Record<string, unknown>;
}

// MessageSender: records the message in message_log; no real delivery until a provider is set (Q23).
const messageSender = {
  name: "log-only",
  async send(models: PodModels, { recipientType, recipientId, channel, template, payload }: Message) {
    return models.MessageLog.create({ recipientType, recipientId, channel, template, payload, status: "queued" });
  },
};

export { paymentProvider, courierProvider, messageSender };

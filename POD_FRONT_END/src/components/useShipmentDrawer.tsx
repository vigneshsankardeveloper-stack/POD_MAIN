"use client";

import type { DrawerConfig, Option, Row } from "@/lib/types";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import RecordDrawer from "@/components/RecordDrawer";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";
import { api } from "@/lib/api";
import { rupees } from "@/lib/format";

const today = () => new Intl.DateTimeFormat("en-CA").format(new Date()); // YYYY-MM-DD, local

/*
  The form that assigns a shipping company to an order, or corrects its shipment's details.
  const { openShipment, shipmentDrawer } = useShipmentDrawer(reload);
  openShipment(order) assigns; openShipment(order, shipment) edits. Render shipmentDrawer once on the page.
*/
export function useShipmentDrawer(onSaved: () => unknown) {
  const router = useRouter();
  const toast = useToast();
  const { menuFor } = useSession();
  const [open, setOpen] = useState<{ order: Row; shipment?: Row; companies: Option[] } | null>(null);

  const openShipment = async (order: Row, shipment?: Row) => {
    try {
      const { data } = await api<Row[]>("/admin/shipping-companies/options");
      const companies = data.map((c) => ({ value: c.shippingCompanyId, label: c.name }));
      // The company in use stays in the list even if it was switched off since.
      if (shipment?.shippingCompanyId && !companies.some((c) => c.value === shipment.shippingCompanyId)) companies.push({ value: shipment.shippingCompanyId, label: `${shipment.courier} (inactive)` });
      if (companies.length) return setOpen({ order, shipment, companies });
      if (!menuFor("/shipping-companies")) return toast.error("No shipping company yet", "Ask an admin to add one under Sales, Shipping Companies.");
      const go = await toast.confirm({ title: "Add a shipping company first", message: "There is no active shipping company to choose from.", confirmLabel: "Go to Shipping Companies" });
      if (go) router.push("/shipping-companies");
    } catch (err) {
      toast.error("Could not load shipping companies", err.message);
    }
  };

  const config = useMemo<DrawerConfig | null>(() => {
    if (!open) return null;
    const { order, shipment, companies } = open;
    const left = Boolean(shipment) && !["created", "ready_for_pickup"].includes(shipment!.status); // the parcel is with the courier
    return {
      noun: "Shipment",
      icon: "truck",
      titleKey: "awb",
      subtitle: () => "",
      hideStatus: true,
      createText: { title: "Assign shipping company", subtitle: `Order ${order.number}. All its items go in one shipment.`, button: "Assign company" },
      fields: [
        { key: "shippingCompanyId", label: "Shipping company", icon: "truck", type: "select", options: [{ value: "", label: "Choose a company" }, ...companies], required: true, readOnly: left },
        { key: "awb", label: "AWB number", icon: "tag", required: true, readOnly: left, maxLength: 40, validate: (v) => (/^[A-Za-z0-9-]{4,40}$/.test(v) ? "" : "Use 4 to 40 letters, numbers or dashes") },
        { key: "shipmentDate", label: "Shipment date", icon: "calendar", type: "date", required: true },
        { key: "expectedDeliveryDate", label: "Expected delivery", icon: "calendar", type: "date", required: true, validate: (v, values) => (values.shipmentDate && v < values.shipmentDate ? "Cannot be before the shipment date" : "") },
        { key: "shippingCharge", label: "Shipping charge (₹)", icon: "cart", type: "money", required: true, wide: true, hint: `What the shipping company charges you.${order.shippingFee === undefined ? "" : ` The customer paid ${rupees(order.shippingFee)} for shipping.`}` },
      ],
    };
  }, [open]);

  const save = async (body: Row) => {
    if (!open) return;
    const { order, shipment } = open;
    const result = shipment ? await api(`/admin/shipments/${shipment.shipmentId}`, { method: "PUT", body }) : await api(`/admin/orders/${order.orderId}/shipment`, { method: "POST", body });
    toast.success(shipment ? "Shipment updated" : "Shipping company assigned", `${order.number}: ${result.message}`);
    await onSaved();
  };

  // Kept while the drawer is open, so a reload behind it does not reset what is being typed.
  const record = useMemo(() => (open?.shipment ? { ...open.shipment, expectedDeliveryDate: open.shipment.eta } : { shipmentDate: today() }), [open]);

  const shipmentDrawer = open && config && (
    <RecordDrawer config={config} record={record} mode={open.shipment ? "edit" : "create"} canEdit onClose={() => setOpen(null)} onSave={save} onError={(message) => toast.error("Could not save the shipment", message)} />
  );
  return { openShipment, shipmentDrawer };
}

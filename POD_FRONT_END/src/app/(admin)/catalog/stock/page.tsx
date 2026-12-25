"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import ListPage from "@/components/ListPage";
import { api } from "@/lib/api";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";
import { filterOn, when, readable } from "@/lib/format";

// Blank stock (doc 03 F-48): set a SKU in stock / low / out. Marking "out" flags open units for Ops.
// CSV import: one "sku_code,status" per line.
const STATUSES = ["in_stock", "low", "out"];

export default function StockPage() {
  const pathname = usePathname();
  const toast = useToast();
  const { menuFor } = useSession();
  const canEdit = Boolean(menuFor(pathname)?.isWritable);
  const [busy, setBusy] = useState<number | null>(null);

  const setStatus = async (row: any, stockStatus: string, reload: () => Promise<void>) => {
    if (stockStatus === row.stockStatus) return;
    setBusy(row.skuId);
    try {
      const result = await api("/admin/stock", { method: "PUT", body: { skuIds: [row.skuId], stockStatus } });
      toast.success("Stock updated", result.message);
      await reload();
    } catch (err) {
      toast.error("Could not update stock", err.message);
    } finally {
      setBusy(null);
    }
  };

  const importCsv = (reload: () => Promise<void>) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const result = await api("/admin/stock/csv", { method: "POST", body: { csv: await file.text() } });
        toast.success("Stock imported", result.message);
        await reload();
      } catch (err) {
        toast.error("Could not import CSV", err.message);
      }
    };
    input.click();
  };

  return (
    <ListPage
      title="Blank Stock"
      description="Which blanks the print partner has. Out-of-stock SKUs stop selling and hold their open orders."
      tableTitle="SKUs"
      filterTitle="Stock Filter"
      path="/admin/stock"
      idKey="skuId"
      searchKeys={["skuCode", "size", (row) => row.style?.name, (row) => row.colour?.name]}
      searchPlaceholder="Search by SKU, style, colour or size..."
      filters={[filterOn("stockStatus", "Stock", STATUSES)]}
      headerActions={(reload) => canEdit && (
        <button type="button" className="btn btn-outline btn-pill" onClick={() => importCsv(reload)}>Import CSV</button>
      )}
      rowActions={(row, reload) => (
        <select className="filter-select" aria-label={`Stock of ${row.skuCode}`} value={row.stockStatus} disabled={!canEdit || busy === row.skuId} onChange={(e) => setStatus(row, e.target.value, reload)}>
          {STATUSES.map((s) => <option key={s} value={s}>{readable(s)}</option>)}
        </select>
      )}
      columns={[
        { key: "skuCode", label: "SKU", render: (row) => <span className="sku-code">{row.skuCode}</span> },
        { key: "product", label: "Product", sortValue: (row) => row.style?.productType?.name, render: (row) => `${row.style?.productType?.name || ""} · ${row.style?.name || ""}` },
        { key: "colour", label: "Colour", sortValue: (row) => row.colour?.name, render: (row) => (row.colour ? <span className="colour-cell"><span className="colour-dot" style={{ background: row.colour.hex }} />{row.colour.name}</span> : "—") },
        { key: "size", label: "Size" },
        { key: "stockUpdatedAt", label: "Updated", render: (row) => when(row.stockUpdatedAt || row.updatedAt) },
      ]}
    />
  );
}

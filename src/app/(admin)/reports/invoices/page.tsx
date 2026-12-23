import ReportView from "@/components/ReportView";

export default function InvoiceReportPage() {
  return <ReportView report="invoices" title="Invoice Report" description="Invoices issued in the dates you pick, with tax, credit notes and the net amount." />;
}

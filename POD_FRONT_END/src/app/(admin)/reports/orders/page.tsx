import ReportView from "@/components/ReportView";

export default function OrdersReportPage() {
  return <ReportView report="orders" title="Orders Report" description="Every order placed in the dates you pick, with payment, status and totals." />;
}

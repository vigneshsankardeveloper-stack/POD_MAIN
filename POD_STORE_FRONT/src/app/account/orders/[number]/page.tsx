import type { Metadata } from "next";
import OrderView from "@/components/OrderView";

export const metadata: Metadata = { title: "Your order · Shunya", robots: { index: false } };
export default async function OrderPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ placed?: string }> }) {
  return <OrderView number={(await params).number} placed={Boolean((await searchParams).placed)} />;
}

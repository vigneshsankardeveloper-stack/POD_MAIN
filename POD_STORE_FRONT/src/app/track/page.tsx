import type { Metadata } from "next";
import Track from "@/components/Track";

export const metadata: Metadata = { title: "Track your order · Shunya" };
export default async function TrackPage({ searchParams }: { searchParams: Promise<{ number?: string | string[] }> }) {
  const { number } = await searchParams;
  return <Track number={typeof number === "string" ? number : ""} />;
}

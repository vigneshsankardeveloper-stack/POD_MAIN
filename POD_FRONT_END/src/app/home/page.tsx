import { redirect } from "next/navigation";

// The old welcome page. Saved links to it open the dashboard.
export default function HomePage() {
  redirect("/dashboard");
}

import Link from "next/link";
import BrandLogo from "@/components/BrandLogo";
import Ornament from "@/components/Ornament";

export default function NotFound() {
  return (
    <main className="notfound">
      <div className="notfound-card">
        <Ornament name="frame-oval" className="notfound-frame" />
        <BrandLogo tone="dark" height={40} />
        <h1>404</h1>
        <p>This page has floated away.</p>
        <Link href="/dashboard" className="btn btn-primary">Back to dashboard</Link>
      </div>
    </main>
  );
}

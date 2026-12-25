"use client";

import { useCurrentUser } from "@/components/SessionProvider";

export default function HomePage() {
  const user = useCurrentUser();
  return (
    <section>
      <header className="page-header">
        <div>
          <h1>Welcome, {user.name}</h1>
          <p className="muted">Use the menu on the left to manage users, roles and menus.</p>
        </div>
      </header>
    </section>
  );
}

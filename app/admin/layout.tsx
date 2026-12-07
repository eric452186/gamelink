import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { requireAdmin } from "@/lib/auth/current";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  return (
    <AppShell variant="admin" user={{ displayName: admin.displayName, email: admin.email }}>
      {children}
    </AppShell>
  );
}

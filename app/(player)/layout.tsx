import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { requirePlayer } from "@/lib/auth/current";
import { levelFromXp } from "@/lib/domain/levels";
import { unreadNotificationCount } from "@/lib/services/campaigns";
import { isVipActive } from "@/lib/services/users";

export default async function PlayerLayout({ children }: { children: ReactNode }) {
  const user = await requirePlayer();
  return (
    <AppShell
      variant="player"
      user={{
        displayName: user.displayName,
        email: user.email,
        levelName: levelFromXp(user.xp).name,
        points: user.points,
        vipActive: isVipActive(user.vipExpiresAt, new Date()),
        unread: unreadNotificationCount(user.id),
      }}
    >
      {children}
    </AppShell>
  );
}

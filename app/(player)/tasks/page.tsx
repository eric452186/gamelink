import { CalendarCheck, Compass, Flame, Orbit, Trophy } from "lucide-react";
import type { Metadata } from "next";
import { AdventureQuiz } from "@/components/player/AdventureQuiz";
import { StargatePuzzle } from "@/components/player/StargatePuzzle";
import { TaskActions } from "@/components/player/TaskActions";
import { Alert, Badge, Card, CardTitle, PageHeader } from "@/components/ui/primitives";
import { requirePlayer } from "@/lib/auth/current";
import { STARGATE_HINT, STARGATE_STAGES, WORLD_BRIEFING } from "@/lib/domain/challenges";
import { getTaskBoard, type TaskView } from "@/lib/services/tasks";

export const metadata: Metadata = { title: "任務挑戰" };

const TASK_LINK: Record<string, string> = {
  DAILY_ADVENTURE: "#adventure",
  ADVANCED_CHALLENGE: "#stargate",
};

function TaskRow({ t }: { t: TaskView }) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line p-4 sm:flex-row sm:items-center sm:justify-between" data-testid={`task-${t.code}`}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium text-ink">{t.name}</p>
          <Badge tone="cyan">+{t.pointsReward} 積分</Badge>
          <Badge tone="brand">+{t.xpReward} XP</Badge>
        </div>
        <p className="mt-1 text-sm text-muted">{t.description}</p>
        {t.progressText ? <p className="mt-1 text-xs text-neon-soft">{t.progressText}</p> : null}
      </div>
      <TaskActions
        code={t.code}
        status={t.status}
        actionHref={TASK_LINK[t.code]}
        pendingLabel={t.code === "DAILY_LOGIN" ? "今日尚未登入" : t.code === "LOGIN_STREAK_7" ? "尚未連續 7 天" : "尚未達成"}
      />
    </li>
  );
}

export default async function TasksPage() {
  const user = await requirePlayer("/tasks");
  const board = getTaskBoard(user.id);
  const daily = board.tasks.filter((t) => t.frequency === "DAILY");
  const once = board.tasks.filter((t) => t.frequency === "ONCE");
  const adventure = board.tasks.find((t) => t.code === "DAILY_ADVENTURE");
  const advanced = board.tasks.find((t) => t.code === "ADVANCED_CHALLENGE");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="任務挑戰"
        title="每日任務與冒險"
        description={`今天是 ${board.today}（台北時間，每日 00:00 換日）。完成任務即可領取積分與 XP；同一任務每期只能領一次。`}
      />
      <Alert tone="info" title="專題模擬遊戲行為">
        GameLink 不開發完整遊戲，也不整合任何真實遊戲資料：以冒險問答與星門解謎模擬遊戲行為，完成條件一律由伺服器驗證。
      </Alert>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardTitle icon={<CalendarCheck className="size-4" aria-hidden />}>每日任務</CardTitle>
          <ul className="space-y-3">
            {daily.map((t) => (
              <TaskRow key={t.code} t={t} />
            ))}
          </ul>
        </Card>
        <Card>
          <CardTitle icon={<Trophy className="size-4" aria-hidden />}>一次性任務</CardTitle>
          <ul className="space-y-3">
            {once.map((t) => (
              <TaskRow key={t.code} t={t} />
            ))}
          </ul>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
            <Flame className="size-3.5 text-amber-300" aria-hidden /> 連續登入以不同的台北日期計算，同一天登入多次只算一天。
          </p>
        </Card>
      </div>

      {adventure ? (
        <Card id="adventure" className="scroll-mt-24">
          <CardTitle icon={<Compass className="size-4" aria-hidden />}>每日冒險：星鏈大陸問答</CardTitle>
          <AdventureQuiz briefing={WORLD_BRIEFING} questions={board.quiz} status={adventure.status} />
        </Card>
      ) : null}

      {advanced ? (
        <Card id="stargate" className="scroll-mt-24">
          <CardTitle icon={<Orbit className="size-4" aria-hidden />}>進階挑戰：開啟星門</CardTitle>
          <StargatePuzzle
            hint={STARGATE_HINT}
            stages={STARGATE_STAGES.map((s) => ({ id: s.id, title: s.title, options: s.options.map((o) => ({ id: o.id, label: o.label })) }))}
            status={advanced.status}
          />
        </Card>
      ) : null}
    </div>
  );
}

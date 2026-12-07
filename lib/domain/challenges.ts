/**
 * 專題模擬遊戲行為：不整合任何真實遊戲資料。
 * - 每日冒險：閱讀世界觀簡報後回答三題問答（題目依玩家與台北日期固定挑選）。
 * - 進階挑戰：星門解謎的三段抉擇。
 * 正確答案只存在伺服器端，前端只拿得到題目與選項。
 */

export const WORLD_BRIEFING = [
  "星鏈大陸「奈克瑟利亞」的首都是懸浮在雲海上的「光環城」。",
  "守護大陸的是「晨星騎士團」，他們的鎧甲以「以太水晶」驅動。",
  "大陸的威脅來自吞噬光芒的「虛空蝕者」，他們只在無月之夜出沒。",
  "旅人搭乘「浮空艇」往返各島，而通往外域的「星門」需要三把符文鑰匙才能開啟。",
  "傳說中的黃金古龍「奧瑞昂」沉睡在光環城下，守護最後一顆以太水晶。",
];

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: { id: string; label: string }[];
  answer: string;
}

export const QUIZ_BANK: readonly QuizQuestion[] = [
  {
    id: "q-capital",
    prompt: "星鏈大陸的首都叫什麼名字？",
    options: [
      { id: "a", label: "光環城" },
      { id: "b", label: "霧港" },
      { id: "c", label: "赤砂堡" },
    ],
    answer: "a",
  },
  {
    id: "q-order",
    prompt: "守護大陸的騎士團名稱是？",
    options: [
      { id: "a", label: "黑曜騎士團" },
      { id: "b", label: "晨星騎士團" },
      { id: "c", label: "潮汐騎士團" },
    ],
    answer: "b",
  },
  {
    id: "q-energy",
    prompt: "騎士團鎧甲的動力來源是什麼？",
    options: [
      { id: "a", label: "雷霆核心" },
      { id: "b", label: "龍之心臟" },
      { id: "c", label: "以太水晶" },
    ],
    answer: "c",
  },
  {
    id: "q-enemy",
    prompt: "「虛空蝕者」會在什麼時候出沒？",
    options: [
      { id: "a", label: "無月之夜" },
      { id: "b", label: "正午烈日" },
      { id: "c", label: "暴風雨中" },
    ],
    answer: "a",
  },
  {
    id: "q-gate",
    prompt: "開啟「星門」需要幾把符文鑰匙？",
    options: [
      { id: "a", label: "一把" },
      { id: "b", label: "三把" },
      { id: "c", label: "七把" },
    ],
    answer: "b",
  },
  {
    id: "q-dragon",
    prompt: "沉睡在光環城下的黃金古龍叫什麼？",
    options: [
      { id: "a", label: "奧瑞昂" },
      { id: "b", label: "賽勒斯" },
      { id: "c", label: "諾娃" },
    ],
    answer: "a",
  },
];

/** 簡單的確定性雜湊（FNV-1a），用來替每位玩家每天挑三題 */
function fnv1a(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function dailyQuiz(userId: number, localDate: string): QuizQuestion[] {
  return [...QUIZ_BANK]
    .map((q) => ({ q, k: fnv1a(`${userId}:${localDate}:${q.id}`) }))
    .sort((a, b) => a.k - b.k)
    .slice(0, 3)
    .map((x) => x.q);
}

/** 給前端的題目（不含答案） */
export function publicQuiz(userId: number, localDate: string) {
  return dailyQuiz(userId, localDate).map(({ id, prompt, options }) => ({ id, prompt, options }));
}

export function gradeQuiz(userId: number, localDate: string, answers: Record<string, string>) {
  const questions = dailyQuiz(userId, localDate);
  const correct = questions.filter((q) => answers[q.id] === q.answer).length;
  return { correct, total: questions.length, passed: correct === questions.length };
}

export const STARGATE_HINT =
  "星門守衛低語：「避開迷霧，走進沉默的洞窟；用火光喚醒壁畫；最後把以太水晶獻給日出方向的符文。」";

export const STARGATE_STAGES = [
  {
    id: "route",
    title: "第一關：選擇路線",
    options: [
      { id: "FOREST", label: "迷霧森林" },
      { id: "CAVE", label: "沉默洞窟" },
      { id: "RIVER", label: "碧藍河道" },
    ],
  },
  {
    id: "tool",
    title: "第二關：使用道具",
    options: [
      { id: "KEY", label: "古老鑰匙" },
      { id: "TORCH", label: "火炬" },
      { id: "ROPE", label: "攀岩繩索" },
    ],
  },
  {
    id: "rune",
    title: "第三關：啟動符文",
    options: [
      { id: "NORTH", label: "北方符文" },
      { id: "EAST", label: "東方符文" },
      { id: "WEST", label: "西方符文" },
    ],
  },
] as const;

const STARGATE_SOLUTION = ["CAVE", "TORCH", "EAST"] as const;

export function checkStargatePath(path: string[]): { passed: boolean; failedAt: number | null } {
  for (let i = 0; i < STARGATE_SOLUTION.length; i += 1) {
    if (path[i] !== STARGATE_SOLUTION[i]) return { passed: false, failedAt: i };
  }
  return { passed: path.length === STARGATE_SOLUTION.length, failedAt: null };
}

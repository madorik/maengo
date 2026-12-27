// 증시 화면의 지난 날 까닭 채우기(2026-12-26). 소식 보관 14일 안의 거래일마다 까닭을 적어 SQL로 내놓는다(DB에 쓰지 않는다: 사용 기록도 남기지 않게 기록 없는 호출을 넘긴다. 읽어 보고 마이그레이션으로 넣는다).
// 실행(apps/web): node --conditions=react-server --env-file=<환경 파일> --import tsx scripts/market-notes-fill.ts <시작일> <끝일> [제목 파일] > notes.sql
import { readFileSync } from "node:fs";
import { indexPeriod, PERIOD_KEYS } from "@maengo/core/index-period";
import { addDays, isMarketClosedDate } from "@maengo/core/kst";
import { openaiChatJson } from "@maengo/core/openai";
import { NOTE_KEYS, type MarketKey, type MarketNote } from "@/lib/market-board";
import type { DailyClose } from "@/lib/market-tape";
import { draftMarketNotes, rankTitles, withDetails, TITLE_MATCH, titleWindow, valueOn, type NoteValue, type TitleRow } from "@/lib/server/market-notes";
import { marketCloses } from "@/lib/server/market-tape";

const [from, to] = process.argv.slice(2);
if (!from || !to) throw new Error("시작일과 끝일을 주세요");
// 셋째 인자로 기사 제목 파일(운영에서 읽기 전용으로 받은 JSON 줄)을 주면 DB 대신 그것을 쓴다
const file = process.argv[4];
const all: TitleRow[] | null = file
  ? readFileSync(file, "utf8").trim().split("\n").map((l) => {
      const r = JSON.parse(l) as Omit<TitleRow, "sources"> & { outlet: string };
      return { ...r, sources: { name: r.outlet, custom: false } };
    })
  : null;
const titles = (slot: "am" | "pm", day: string, match: RegExp) => {
  if (!all) return undefined;
  const [a, b] = titleWindow(slot, day).map((t) => Date.parse(t));
  return rankTitles(all.filter((r) => { const t = Date.parse(r.published_at); return t >= a! && t <= b! && match.test(r.title); }));
};
const closes = new Map<MarketKey, DailyClose[]>();
for (const key of [...NOTE_KEYS.pm, ...NOTE_KEYS.am]) closes.set(key, await marketCloses(key));

/** 그날까지의 지수 한 주 등락(재검토가 견준다) */
const periodsOn = (day: string) => Object.entries(PERIOD_KEYS).flatMap(([key, name]) => indexPeriod(name, closes.get(key as MarketKey) ?? [], day) ?? []);

const jobs: Promise<MarketNote[]>[] = [];
for (let day = from; day <= to; day = addDays(day, 1)) {
  for (const slot of ["pm", "am"] as const) {
    if (slot === "pm" && isMarketClosedDate(day)) continue;
    const values = NOTE_KEYS[slot].map((k) => valueOn(k, closes.get(k)!, day)).filter((v): v is NoteValue => !!v);
    if (!values.some((v) => v.key === "kospi" || v.key === "nasdaq")) continue;
    jobs.push(
      draftMarketNotes(slot, day, values, titles(slot, day, new RegExp(TITLE_MATCH[slot], "i")), openaiChatJson).then((n) => withDetails(n, values, openaiChatJson, { periods: periodsOn(day) })).catch((e: unknown) => {
        console.error(day, slot, String(e));
        return [];
      }),
    );
  }
}
const notes = (await Promise.all(jobs)).flat();
const q = (s: string) => `'${s.replaceAll("'", "''")}'`;
console.log("insert into public.market_notes (day, key, value, pct, change, why, tag, sources, detail, review) values");
console.log(notes.map((n) => `  (${q(n.day)}, ${q(n.key)}, ${n.value}, ${n.pct}, ${n.change == null ? "null" : Number(n.change.toFixed(4))}, ${q(n.why)}, ${q(n.tag)}, ${q(JSON.stringify(n.sources))}::jsonb, ${n.detail ? `${q(JSON.stringify(n.detail))}::jsonb` : "null"}, ${n.review ? `${q(JSON.stringify(n.review))}::jsonb` : "null"})`).join(",\n"));
console.log("on conflict (day, key) do nothing;");
for (const n of notes) console.error(n.day, n.key.padEnd(7), String(n.pct).padStart(6), "|", n.why || "-", "|", n.tag, "|", n.detail ? `분석 ${n.detail.points.length}` : "분석 없음", "|", n.review?.error ?? n.review?.notes.map((x) => `${x.action} ${x.key} ${x.problem}`).join(" / ") ?? "");

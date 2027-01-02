import 'server-only';
import { createHash } from 'node:crypto';
import { GEMINI_MODELS, OPENAI_MODELS } from '@maengo/core/ai';
import { geminiChatJson } from '@maengo/core/gemini';
import { PERSONA, SEGMENT_TAIL_MS, trimSilence, withTrailingSilence } from '@maengo/core/audio';
import { domesticMarket, isOdds } from '@maengo/core/market-call';
import { anchorVoice, type AnchorVoice, carryMarks, carryNoteText, unsaidCarry, type ScriptCarry, opensElsewhere, reopenNote, withoutCall, sentencesOf, spokenOps, BRIEFING_EDIT_SYSTEM, BRIEFING_JUDGE_SCHEMA, BRIEFING_JUDGE_SYSTEM, BRIEFING_SCRIPT_SCHEMA, briefingEditPrompt, briefingJudgePrompt, briefingScriptPrompt, scriptGround, specSentences, briefingScriptSystem, cleanBriefingScript, heldSentences, judgeIssues, slotWords, withClose, withUsDay, type BriefingIssue, type BriefingScriptInput } from '@maengo/core/briefing-script';
import { withoutHousing } from '@maengo/core/feed';
import { periodLine, todayClose, type IndexPeriod } from '@maengo/core/index-period';
import { addDays, BRIEFING_TIMES, isMarketClosedDate, isWeekendDate, kstDate, lastTradingDay } from '@maengo/core/kst';
import { fundLine } from '@maengo/core/money';
import { COMMON_BRIEFING, slotName } from '@maengo/core/sections';
import { isLinkTopicId } from '@maengo/core/topics';
import type { Voice } from '@maengo/core/types';
import type { FeedItem } from '../types';
import { pctText, scriptBoard, spokenClose } from '../market-tape';
import { nightOf, withNight } from '../night-moves';
import { nextWeekNumbers, officialWeek, soonNumbers, spokenAhead, spokenSoon } from '../report-view';
import { keptNote, keptOf, missesKept, promiseOf, withKept, withPromise, type AnchorPromise, type NextPromise } from '../anchor-promise';
import type { Outlook } from '@maengo/core/outlook';
import { weekStart } from '@maengo/core/report';
import { lastUsSession } from '@maengo/core/market-days';
import type { ScriptReview } from '../script-review';
import { avoidLines } from '../briefing-review';
import { cameOut } from '../insight-rules';
import { basicTts, logUsage, premiumTts, ttsEngineFor, type TtsEngine } from './ai';
import { alignOfficialDates, tonightUs } from '@maengo/core/issue-watch';
import { plainItem, weekNotStreakAll } from '@maengo/core/plain-terms';
import { audioStore } from './audio-store';
import { carryNotes } from './carry';
import { usReleaseDates } from './us-releases';
import { dayLine, type BriefingInsight } from './briefing-insight';
import { db } from './db';
import { pastBriefingItems } from './feed';
import { recordUse } from './limits';
import { encodeMp3 } from './mp3';
import { openAiKey, openaiJson } from './openai';
import { loadProfile, type Profile } from './profile';
import { indexPeriods, overnightTape } from './market-tape';
import { ratesNow } from './markets';
import { groundScript, reviewScript } from './script-review';

// 앵커 브리핑(2026-12-05 사용자 '너가 얘기한 대로 진행해 봐, 구현까지 시작해', 이름 '앵커 브리핑'). Premium만 → 2026-12-25부터 Free도 출근길은 끝까지 → 2027-01-02부터 퇴근길도 끝까지, Free 퇴근길만 기본 목소리(core/briefing-script anchorVoice).
// 그 브리핑(출근길·퇴근길)의 이슈 분석과 소식으로 루나가 쓴 경제 뉴스 앵커 원고(core/briefing-script: 쓰기 → 데스크 다듬기, 합쇼체, 1,350자 안 = 3분 안)를
// Premium 목소리에 앵커 말투를 얹어 합성하고, 플레이어의 '앵커 브리핑' 탭(components/providers/AnchorProvider.tsx, 2026-12-06)이 따로 <audio> 하나로 튼다.
// - 원고는 그 브리핑의 분석 줄(briefing_insights.data.anchor)에 둔다: 브리핑마다 한 번, 보관은 그 줄과 같이 14일(따로 표를 두지 않는다).
// - 음성은 저장소 audio/anchor/<원고·목소리 해시>.mp3. 원고가 같으면 다시 만들지 않는다.
// - 배송 직후(app/api/cron/deliveries) Premium의 원고와 음성을 미리 만들어 둔다(prewarmAnchors). 못 만들었으면 누를 때 만든다(수십 초).
// - 2026-12-08 Free는 공통 원고(사용자 '기다림없이 줄일수있는곳 하자. 1, 2' → 같은 날 '프리미엄은 지금처럼 개별로 하고, 프리만 공통으로' → '응').
//   Free 미리 듣기는 첫머리 20초만 들려주는데 최근 온 Free마다 하루 두 번 3분 원고 전체(루나)와 첫머리 음성을 따로 만들었다.
//   이제 Free는 그날 그 브리핑마다 원고 하나(sharedAnchor, 표 briefing_anchors)의 첫머리를 듣고, 음성은 원고·목소리마다 한 번이라 브리핑마다 둘을 넘지 않는다.
//   Premium(체험 포함)은 그대로 그 회원 이슈 분석으로 쓴 원고(ownScript, 화면 이슈 분석과 같은 이슈·차례).
//   같은 날 사용자 '개별로 만들어놨는데 안들어올수도있잖아? 미리 만들지말고 앱 실행했을때 안만들어져있으면 만들게하자': Premium 원고·음성은 배송 직후 미리 만들지 않고
//   앱을 열어 오늘 화면을 보낸 뒤 만든다(app/(app)/(main)/today/page.tsx). 그 전에 알림을 눌러 앵커부터 들으면 그 자리에서 만든다(원고 약 10초 + 음성, 기다림 안내가 나온다).
//   공통 원고를 못 쓰면(표가 아직 없음·실패) Free도 예전처럼 그 회원 것으로 쓴다.
// - 2026-12-24 공통 브리핑(사용자 '전부 공통으로 바꾸고 부동산 빼줘', core/sections COMMON_BRIEFING): 모두 같은 소식·이슈 분석을 받으니 Premium도 공통 원고 전체를 듣는다.
//   음성은 원고·목소리 해시라 Premium 수만큼 늘지 않는다. COMMON_BRIEFING을 끄면 위처럼 Premium은 그 회원 원고로 돌아간다.

const VERSION = 1;

/** 앵커 말투(Gemini 음성 지시). 2026-12-05 사용자 '브리핑 뉴스 앵커 같은 목소리로 말해야 해'. 소개 페이지 샘플(scripts/landing-anchor-samples.ts)과 소식 듣기(episode.ts, 2026-12-07)도 같은 말투 */
export const ANCHOR_STYLE =
  'Read this as a Korean TV economic news anchor delivering a commute business briefing: clear, confident and trustworthy, a steady professional pace (neither rushed nor slow), crisp articulation and measured authority. Polished broadcast tone with natural Korean news intonation and short natural pauses between paragraphs. Keep sentence endings firm and clean; do not raise, stretch or sing the final syllables.';

/** funds: 이 원고 재료에 준 자금 한 줄(같은 줄을 14일 안에 다시 들려주지 않게 남긴다) */
type Anchor = { v: number; paragraphs: string[]; at: string; funds?: string[] };
type Row = { data: (BriefingInsight & { anchor?: Anchor }) | null };

async function readRow(userId: string, date: string, slot: 'am' | 'pm'): Promise<Row['data']> {
  const { data, error } = await db.from('briefing_insights').select('data').eq('user_id', userId).eq('date', date).eq('slot', slot).maybeSingle();
  if (error) throw new Error(`briefing_insights: ${error.message}`);
  return (data as Row | null)?.data ?? null;
}

/** 이슈 이름 앞 둘(플레이어 '앵커 브리핑' 탭 제목 '…부터 …까지'). 분석이 없으면 빈 배열 */
const topicsOf = (flows: readonly { title?: string }[] | undefined): string[] =>
  (flows ?? [])
    .slice(0, 2)
    .map((f) => f.title)
    .filter((t): t is string => typeof t === 'string' && t.length > 0);

const dateLabel = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일`;
};

/**
 * 다듬기 방식(2026-12-06 사용자 'Jev 같은 스킬로 분석 퀄리티·성능·속도는 높이고 비용은 낮추게', scripts/eval-anchor.ts로 견줘 고른다).
 * - always: 쓰기 → 루나 데스크 다듬기(예전 방식, 루나 두 번)
 * - judge: 쓰기 → 판단 모델(Gemini Flash-Lite) 검사 → 걸린 원고만 짚은 곳 위주로 다듬기
 * - none: 쓰기만
 */
export type AnchorEditMode = 'always' | 'judge' | 'none';
// 2026-12-06 시험(scripts/eval-anchor.ts, 최근 브리핑 10개, 루나가 방식 모르게 채점): 늘 다듬기 3.9/3.9/사실 오류 0.5·16.9초,
// 검사 뒤 다듬기 3.9/4.2/0.2·24.5초(Gemini 검사가 3~15초 걸리고 10개 중 9개를 걸었다), 다듬기 없음 4.1/4.2/0.3·10.1초 → 다듬기 없음
export const ANCHOR_EDIT_MODE: AnchorEditMode = 'none';

export interface ScriptRun {
  paragraphs: string[] | null;
  draft: string[];
  /** 검사가 짚은 곳(judge일 때) */
  issues: BriefingIssue[];
  edited: boolean;
  ms: { draft: number; judge: number; edit: number };
}

/** 원고 쓰기. 다듬기가 안 되면 초안을 다듬어 쓴다. 못 쓰면 paragraphs가 null. kinds는 비용 기록 종류(시험은 따로 센다) */
export async function writeScriptWith(input: BriefingScriptInput, mode: AnchorEditMode, kinds = { draft: 'anchor', edit: 'anchor_edit' }): Promise<ScriptRun> {
  const run = await writeScriptRun(input, mode, kinds);
  // 토·일 원고는 '오전·오후' 경제 브리핑(2026-12-19 사용자 '주말인데 무슨 출근길이야')
  if (run.paragraphs) run.paragraphs = withoutCall(withNight(withUsDay(withClose(slotWords(run.paragraphs, input.slotLabel, /[토일]요일/.test(input.dateLabel)), input.close), input.usDay), nightFor(input)), input.today).map(domesticMarket);
  return run;
}

/** 원고와 견줄 간밤 반도체 지수·종목 마감(제목과 같은 규칙, lib/night-moves) */
const nightFor = (input: BriefingScriptInput) => (input.night ? nightOf(input.night) : null);

async function writeScriptRun(input: BriefingScriptInput, mode: AnchorEditMode, kinds: { draft: string; edit: string }): Promise<ScriptRun> {
  const run: ScriptRun = { paragraphs: null, draft: [], issues: [], edited: false, ms: { draft: 0, judge: 0, edit: 0 } };
  const apiKey = openAiKey();
  if (!apiKey) return run;
  const source = briefingScriptPrompt(input);
  let t = Date.now();
  const system = briefingScriptSystem({ marketClosed: input.marketClosed, slotLabel: input.slotLabel, board: !!input.board?.length, today: !!input.today, close: !!input.close, week: !!input.week, ops: !!input.ops?.length, ahead: !!input.ahead?.length, soon: !!input.soon?.length, usDay: !!input.usDay, carry: !!input.carry?.length, kept: !!input.kept, stocks: !!input.stocks?.length });
  // OpenAI가 막히면(크레딧 소진·혼잡·시간 초과) 이슈 분석처럼 Gemini가 대신 쓴다(2026-12-28: 크레딧이 바닥나자 글은 Gemini로 나왔는데 원고만 없어 브리핑에서 들을 것이 사라졌다).
  // 한 번 막히면 이 원고는 끝까지 Gemini로. Gemini 키도 없으면 예전처럼 못 쓴 것으로
  const gemini = process.env.GEMINI_API_KEY?.trim();
  let blocked = false;
  const write = async (note = ''): Promise<unknown> => {
    const user = note ? `${source}\n\n${note}` : source;
    if (!blocked) {
      try {
        return await openaiJson<unknown>({ apiKey, model: OPENAI_MODELS.anchor, kind: kinds.draft, system, user, schema: BRIEFING_SCRIPT_SCHEMA, name: 'briefing_script', timeoutMs: 60_000, effort: 'medium' });
      } catch (e) {
        if (!gemini) throw e;
        console.error('[anchor] OpenAI 실패, Gemini로', String((e as Error)?.message ?? e).slice(0, 160));
        blocked = true;
      }
    }
    return geminiChatJson<unknown>({ apiKey: gemini!, model: GEMINI_MODELS.insight, kind: 'anchor', system, turns: [{ role: 'user', text: user }], schema: BRIEFING_SCRIPT_SCHEMA, timeoutMs: 60_000, onUsage: logUsage });
  };
  let draft = await write();
  const linesOf = (raw: unknown) => ((raw as { paragraphs?: unknown } | null)?.paragraphs as unknown[] | undefined)?.filter((p): p is string => typeof p === 'string') ?? [];
  // 첫마디가 화면 큰 제목과 다른 이야기면 한 번 다시 쓰게 한다(2026-12-27 퇴근길: 의사록 제목에 한은 대출 한도로 열었다). 거르기에 첫 문장이 빠져 어긋나는 것도 보게 거른 글로 본다
  const topic = input.issues[0]?.title ?? '';
  const elsewhere = (raw: unknown) => opensElsewhere(cleanBriefingScript(raw, source) ?? linesOf(raw), input.headline, topic);
  if (elsewhere(draft)) {
    const was = sentencesOf(linesOf(draft).join(' ')).find((x) => !/경제 브리핑입니다\.?$/.test(x)) ?? '';
    console.info('[anchor] 첫마디가 큰 제목과 달라 다시 씀', input.headline.slice(0, 60), '|', was.slice(0, 60));
    const again = await write(reopenNote(input.headline, topic, was)).catch(() => null);
    if (linesOf(again).length && !elsewhere(again)) draft = again;
  }
  // 바뀐 소식·놓친 소식을 빠뜨렸으면 한 번 다시 쓰게 한다(2026-12-28). 다시 쓴 것이 덜 빠뜨리고 첫마디도 맞을 때만 쓴다
  const unsaid = (raw: unknown) => unsaidCarry(cleanBriefingScript(raw, source) ?? linesOf(raw), input.carry);
  // 직전 브리핑이 예고한 결과를 빠뜨린 것도 같이(2027-01-02, lib/anchor-promise.ts). 예고했다는 말만 빠졌으면 다시 쓰지 않고 나중에 한 문장을 끼운다(withKept)
  const broke = (raw: unknown) => missesKept(cleanBriefingScript(raw, source) ?? linesOf(raw), input.kept);
  const left = linesOf(draft).length ? unsaid(draft) : [];
  const lost = broke(draft);
  if (left.length || lost) {
    console.info('[anchor] 꼭 전할 소식이 빠져 다시 씀', JSON.stringify([...left.map((x) => `${x.why} ${x.title.slice(0, 50)}`), ...(lost ? [`예고 ${input.kept!.name}`] : [])]));
    const again = await write([...(left.length ? [carryNoteText(left)] : []), ...(lost ? [keptNote(input.kept!)] : [])].join('\n\n')).catch(() => null);
    const missing = (n: number, k: boolean) => n + Number(k);
    if (linesOf(again).length && missing(unsaid(again).length, broke(again)) < missing(left.length, lost) && !(elsewhere(again) && !elsewhere(draft))) draft = again;
  }
  run.ms.draft = Date.now() - t;
  run.draft = linesOf(draft);
  if (!run.draft.length) return run;
  if (mode === 'none') {
    run.paragraphs = cleanBriefingScript(draft, source);
    // 거르기에 걸려 빠질 문장이 있으면 그 문장만 고쳐 쓰게 한 번 더 부른다(2026-12-27: 이름을 말한 앞 문장이 빠지고 '두 회사의 시가총액은…'만 남았다).
    // 고친 원고가 덜 빠질 때만 쓴다. 걸린 문장이 없으면(보통) 부르지 않는다
    // 제품 규격 숫자를 읽는 문장도 함께 고친다(2026-12-28, core specSentences)
    const flagged = (raw: unknown): BriefingIssue[] => {
      const held = heldSentences(raw, source);
      return [...held, ...specSentences(raw).filter((x) => !held.some((h) => h.paragraph === x.paragraph && h.sentence === x.sentence))];
    };
    const held = flagged(draft);
    if (!held.length) return run;
    console.info('[anchor] 빠질 문장 고쳐 쓰기', JSON.stringify(held.map((h) => h.sentence.slice(0, 60))));
    t = Date.now();
    run.issues = held;
    const fixed = await editRaw(run.draft, held, source, kinds.edit, true);
    run.ms.edit = Date.now() - t;
    const again = fixed ? cleanBriefingScript(fixed, source) : null;
    // 고친 원고가 첫마디를 다른 이야기로 바꿔 놓았으면 쓰지 않는다
    if (again && flagged(fixed).length < held.length && !(elsewhere(fixed) && !elsewhere(draft))) {
      run.edited = true;
      run.paragraphs = again;
    }
    return run;
  }
  if (mode === 'judge') {
    t = Date.now();
    run.issues = await judgeScript(run.draft, source);
    run.ms.judge = Date.now() - t;
    // 걸린 곳이 없으면 초안 그대로(루나 다듬기를 건너뛴다)
    if (!run.issues.length) {
      run.paragraphs = cleanBriefingScript(draft, source);
      if (run.paragraphs) return run;
    }
  }
  t = Date.now();
  const cleaned = await editDraft(run.draft, run.issues, source, kinds.edit);
  run.ms.edit = Date.now() - t;
  run.edited = !!cleaned;
  run.paragraphs = cleaned ?? cleanBriefingScript(draft, source);
  return run;
}

/** 루나 데스크 다듬기(짚은 곳이 있으면 그곳 위주로). 못 하면 null */
export async function editDraft(draft: string[], issues: BriefingIssue[], source: string, kind = 'anchor_edit'): Promise<string[] | null> {
  const edited = await editRaw(draft, issues, source, kind);
  return edited ? cleanBriefingScript(edited, source) : null;
}

/** 다듬기 답 그대로(거르기 전) */
async function editRaw(draft: string[], issues: BriefingIssue[], source: string, kind: string, withSource = false): Promise<unknown> {
  const apiKey = openAiKey();
  if (!apiKey) return null;
  return openaiJson<unknown>({ apiKey, model: OPENAI_MODELS.anchor, kind, system: BRIEFING_EDIT_SYSTEM, user: briefingEditPrompt(draft, issues, withSource ? source : ''), schema: BRIEFING_SCRIPT_SCHEMA, name: 'briefing_script_edit', timeoutMs: 60_000, effort: 'medium' }).catch(() => null);
}

/** 원고 검사(판단 모델). 키가 없거나 실패하면 '짚은 곳 없음'이 아니라 다듬기로 넘어가게 문제 하나를 돌려준다 */
async function judgeScript(paragraphs: string[], source: string): Promise<BriefingIssue[]> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const fallback: BriefingIssue[] = [{ paragraph: 1, sentence: paragraphs[0]!.slice(0, 80), problem: '검사를 못 해 전체를 다듬는다' }];
  if (!apiKey) return fallback;
  try {
    const raw = await geminiChatJson<unknown>({ apiKey, model: GEMINI_MODELS.judge, kind: 'anchor_judge', system: BRIEFING_JUDGE_SYSTEM, turns: [{ role: 'user', text: briefingJudgePrompt(paragraphs, source) }], schema: BRIEFING_JUDGE_SCHEMA, timeoutMs: 20_000, onUsage: logUsage });
    return judgeIssues(raw, paragraphs.length);
  } catch (e) {
    console.warn('[anchor] 원고 검사 실패, 전체를 다듬는다', String((e as Error)?.message ?? e).slice(0, 120));
    return fallback;
  }
}

/** 원고 쓰기(운영): 정해 둔 다듬기 방식으로 */
async function writeScript(input: BriefingScriptInput): Promise<string[] | null> {
  return (await writeScriptWith(input, ANCHOR_EDIT_MODE)).paragraphs;
}

/** 원고 하나에 넣는 자금 한 줄 수 */
const FUND_LINES_MAX = 2;
/**
 * 같은 자금 한 줄은 이 기간 안에 다시 넣지 않는다(소식 보관과 같은 14일). 월별 금리는 한 달 내내 같은 값이고 기준금리는 한 달 전과 견줘
 * 그대로 두면 날마다 같은 줄을 듣는다(2026-12-09 운영 2주 계산: 10월 주담대 금리 줄이 11-29부터 날마다 나왔다)
 */
const FUND_REPEAT_DAYS = 14;

/** 그 회원이 최근(FUND_REPEAT_DAYS) 다른 브리핑 원고에서 이미 받은 자금 한 줄 */
/**
 * 출근길 원고가 먼저 말할 오늘 국내 증시 재료(2026-12-29 시안). 화면의 포인트와 개장 뒤 볼 것. 상승·하락 비율과 그 이유는 넘기지 않는다(앵커는 방향을 말하지 않는다).
 * 12-29 전에 저장한 예상(비율이 없는 것)이나 비율을 못 만든 아침엔 넣지 않는다
 */
function todayOf(slot: 'am' | 'pm', row: Pick<BriefingInsight, 'preview' | 'ops'>): Pick<BriefingScriptInput, 'today'> {
  const { preview, ops } = row;
  if (slot !== 'am' || !preview || !isOdds(preview.odds)) return {};
  return {
    today: {
      points: (preview.points ?? []).map((p) => `${p.name}: ${p.reach}(${p.side === 'up' ? '상승 요인' : '하락 요인'}${p.quote ? `, ${p.quote.name} ${pctText(p.quote.pct)}` : ''})`),
      ...(preview.watch ? { watch: [preview.watch.text.replace(/\s?보기$/, ''), preview.watch.note].filter(Boolean).join(', ') } : {}),
      ...(ops?.some((o) => o.startsWith('오늘 배당락')) ? { note: '배당락: 배당 몫만큼 낮은 값에서 시작하기 쉬운 날이라, 그만큼 내려서 시작해도 나쁜 소식은 아님' } : {}),
    },
  };
}

/** 출근길 원고에 넘기는 국내 증시 앞 숫자(2026-12-26, lib/market-tape scriptBoard). 숫자 칸을 못 받은 날은 넣지 않는다. 전 거래일 코스피 등락은 우리 종가로(2026-12-29) */
function boardOf(date: string, slot: 'am' | 'pm', row: Pick<BriefingInsight, 'overnight' | 'tapeFlow' | 'preview' | 'ops'>, periods: readonly IndexPeriod[]): { board?: string[] } {
  const kospi = periods.find((p) => p.name === '코스피' && p.last.day === lastTradingDay(date));
  const board = slot === 'am' ? scriptBoard(row.overnight, row.tapeFlow, { today: !!todayOf(slot, row).today, prev: kospi?.day != null ? { day: kospi.last.day, pct: kospi.day } : null }) : [];
  return board.length ? { board } : {};
}

/** 출근길 원고에 넘기는 간밤 미국 주요 종목 마감(lib/server/market-tape overnightTape, 화면 숫자 칸과 같은 뉴욕 마감일 것만, 2026-12-29). 못 받으면 넣지 않는다. night는 다 쓴 원고와 견줄 값(AI에 주지 않는다, 장이 쉬는 날도) */
async function stocksOf(date: string, slot: 'am' | 'pm'): Promise<Pick<BriefingScriptInput, 'stocks' | 'night'>> {
  // 어제 출근길 원고를 오늘 늦게 만들면 지금 시세는 그 다음 밤 것이라 견주지 않는다(2026-12-29 검토)
  if (slot !== 'am' || date !== kstDate()) return {};
  const { stocks = [], preview } = await overnightTape(date).catch(() => ({ stocks: undefined, preview: undefined }));
  const sox = preview?.quotes.find((q) => q.name === '필라델피아 반도체')?.pct;
  return { ...(stocks.length && !isMarketClosedDate(date) ? { stocks } : {}), ...(sox === undefined ? {} : { night: { sox, stocks } }) };
}

/** 화면 글 검수에서 소식에 근거가 없다고 나온 말(lib/briefing-review avoidLines, 2026-12-27) */
function avoidOf(row: Pick<BriefingInsight, 'review'>): { avoid?: string[] } {
  const avoid = avoidLines(row.review);
  return avoid.length ? { avoid } : {};
}

/** 원고에 꼭 넣을 소식: 앞서 전한 것이 바뀐 소식과 출근길이 놓친 큰 소식(공통 목록의 표시, lib/server/carry.ts, 2026-12-28) */
export async function carryOf(date: string, slot: 'am' | 'pm', items: readonly Pick<FeedItem, 'clusterId' | 'title' | 'short' | 'body' | 'publishedAt'>[]): Promise<{ carry?: ScriptCarry[] }> {
  const notes = await carryNotes(date, slot).catch(() => new Map<number, never>());
  const carry = items.map((i) => withoutHousing(i)).flatMap((i): ScriptCarry[] => {
    const n = notes.get(i.clusterId);
    if (!n) return [];
    const marks = carryMarks(`${i.title} ${i.short}`);
    return [{ ...(n.kind === 'missed' ? { kind: 'missed' as const, title: i.title, when: cameOut(i.publishedAt, date) } : { kind: 'changed' as const, title: i.title, ...(n.before ? { before: n.before } : {}), ...(n.told ? { told: n.told } : {}) }), ...(marks.length ? { marks } : {}) }];
  });
  return carry.length ? { carry } : {};
}

/** 평일 출근길인데 밤사이 뉴욕 장이 없었으면(월요일·미국 휴장 다음 날) 마지막 장의 요일(core/market-days lastUsSession, 2026-12-27) */
export function usDayOf(date: string, slot: 'am' | 'pm'): { usDay?: string } {
  const usDay = slot === 'am' && !isMarketClosedDate(date) ? lastUsSession(date) : null;
  return usDay ? { usDay } : {};
}

/**
 * 퇴근길, 장이 열린 날 원고에 넘기는 오늘 우리 증시 마감(core/index-period todayClose, 2026-12-27). 종가를 못 받았으면 넣지 않는다.
 * 화면 '오늘 장 마감' 칸(row.close)의 누가·업종도 같이 넘긴다(2026-12-29). 아침 비율과 실제를 견주는 줄은 화면에만 있고 앵커는 말하지 않는다(2026-12-29 사용자 '앵커는 그 얘기 안해도돼')
 */
export function closeOf(date: string, slot: 'am' | 'pm', periods: readonly IndexPeriod[], row?: Pick<BriefingInsight, 'close'>): Pick<BriefingScriptInput, 'close'> {
  const close = slot === 'pm' && !isMarketClosedDate(date) ? todayClose(periods, date) : null;
  if (!close) return {};
  return { close: { ...close, ...(row?.close ? spokenClose(row.close) : {}) } };
}

/**
 * 원고에 넘기는 달력: 시장 운영 소식(화면 줄과 같은 글, 이슈 분석에 저장된 값)과, 일요일 오후엔 다음 주 일정(2026-12-27).
 * 그 밖의 날엔 다음 같은 때 브리핑 전에 나올 숫자(soon): 전엔 이슈 분석이 볼 것으로 적었을 때만 말해,
 * 12-23 퇴근길 연습이 그날 밤 물가 발표를 '다음으로 … 발표됩니다'라고만 했다. 발표일을 못 읽어도 원고는 쓴다
 */
export async function calendarOf(date: string, slot: 'am' | 'pm', ops: readonly string[] | undefined): Promise<{ ops?: string[]; ahead?: string[]; soon?: string[] }> {
  const sunday = slot === 'pm' && new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
  const releases = await usReleaseDates(date).catch(() => []);
  const said = (ops ?? []).join(' ');
  const week = sunday ? nextWeekNumbers(addDays(date, -6), releases) : [];
  const soon = sunday ? [] : spokenSoon(soonNumbers(date, slot, releases), date);
  // 시장 운영 줄에 이미 있는 것(배당 막차·첫 거래일)과, 휴장 바로 앞 '마지막 거래일'은 빼서 고를 것을 줄인다
  const ahead = spokenAhead(week.filter((x) => !(/결산배당/.test(x.label) && /결산배당/.test(said)) && !(/첫 거래일/.test(x.label) && /첫 거래일/.test(said)) && !(/마지막 거래일/.test(x.label) && week.some((y) => /휴장/.test(y.label)))));
  return { ...(ops?.length ? { ops: spokenOps(ops) } : {}), ...(ahead.length ? { ahead } : {}), ...(soon.length ? { soon } : {}) };
}

async function heardFunds(userId: string, date: string, slot: 'am' | 'pm'): Promise<Set<string>> {
  const { data, error } = await db.from('briefing_insights').select('date,slot,funds:data->anchor->funds').eq('user_id', userId).gte('date', addDays(date, -FUND_REPEAT_DAYS)).lte('date', date);
  if (error) {
    console.warn('[anchor] 받은 자금 한 줄 읽기 실패', error.message);
    return new Set();
  }
  const rows = (data ?? []) as { date: string; slot: string; funds: unknown }[];
  return new Set(rows.filter((r) => !(r.date === date && r.slot === slot) && Array.isArray(r.funds)).flatMap((r) => (r.funds as unknown[]).filter((x): x is string => typeof x === 'string')));
}

/**
 * 그 브리핑의 앵커 원고 재료(이슈 분석 + 소식). 분석이 없거나 소식이 2개 미만이면 null. 시험(scripts/eval-anchor.ts)도 같은 재료를 쓴다.
 * Premium이면 금리·환율이 움직인 이슈에 자금 한 줄(core/money.ts fundLine)을 붙인다. 공통 원고(sharedInput, Free)에는 없다
 */
export async function anchorInput(profile: Profile, date: string, slot: 'am' | 'pm', items?: FeedItem[], row?: Row['data']): Promise<BriefingScriptInput | null> {
  const data = row ?? (await readRow(profile.id, date, slot));
  if (!data?.flows?.length) return null;
  const list = items ?? (await pastBriefingItems(profile, date, slot)) ?? [];
  if (list.length < 2) return null;
  // 자금 한 줄(2026-12-09): Premium만, 금리·환율이 움직인 이슈 끝에 원고 전체 둘까지(숫자가 많으면 듣기 힘들다, 같은 날 '핵심적인 부분만 숫자로').
  // 최근 14일 안에 받은 줄은 다시 넣지 않는다
  const heard = profile.limits.audio && data.flows.some((f) => f.markets?.length) ? await heardFunds(profile.id, date, slot) : new Set<string>();
  let funds = 0;
  const fundOf = (f: BriefingInsight['flows'][number]) => {
    if (!profile.limits.audio || funds >= FUND_LINES_MAX || !f.markets?.length) return undefined;
    const line = fundLine(f.markets);
    if (!line || heard.has(line)) return undefined;
    heard.add(line);
    funds++;
    return line;
  };
  const periods = await indexPeriods(date, slot === 'pm').catch(() => [] as IndexPeriod[]);
  return {
    dateLabel: dateLabel(date),
    slotLabel: slotName(slot, date),
    ...(isMarketClosedDate(date) ? { marketClosed: true } : boardOf(date, slot, data, periods)),
    ...usDayOf(date, slot),
    ...avoidOf(data),
    ...closeOf(date, slot, periods, data),
    ...(await stocksOf(date, slot)),
    ...(await calendarOf(date, slot, data.ops)),
    headline: data.headline ?? '',
    ...todayOf(slot, data),
    issues: data.flows.map((f) => ({
      title: f.title,
      claim: f.claim,
      fact: f.fact,
      effect: f.effect,
      figure: f.figure,
      watch: (f.watch ?? []).map((text, k) => ({ text, date: f.watchDates?.[k] || undefined })),
      fund: fundOf(f),
    })),
    items: list.map((i) => withoutHousing(plainItem(i, date))).map((i) => ({ title: i.title, short: i.short, body: i.body })),
  };
}

type SharedAnchor = {
  v: number;
  paragraphs: string[];
  /** 탭 제목 '…부터 …까지'(원고에 넣은 이슈 앞 둘) */
  topics: string[];
  /** 원고에 넣은 이슈의 대표 소식 번호(차례대로) */
  ids: number[];
  /** 고를 때 본 그 브리핑의 이슈 분석 수(회원 수) */
  rows: number;
  at: string;
  /** 쓴 직후 재검토한 기록(2026-12-26, lib/script-review.ts) */
  review?: ScriptReview;
  /** 맺음말에서 결과를 전하겠다고 약속한 일정(2027-01-02, lib/anchor-promise.ts). 다음 원고가 읽어 답한다 */
  promise?: AnchorPromise;
};

const g = globalThis as typeof globalThis & {
  __maengoAnchorScript?: Map<string, Promise<string[] | null>>;
  __maengoAnchorAudio?: Map<string, Promise<string>>;
  __maengoSharedAnchor?: Map<string, Promise<SharedAnchor | null>>;
  __maengoSharedAnchorFail?: Map<string, number>;
};
const scriptInflight = (g.__maengoAnchorScript ??= new Map());
const audioInflight = (g.__maengoAnchorAudio ??= new Map());
const sharedInflight = (g.__maengoSharedAnchor ??= new Map());
const sharedFailedAt = (g.__maengoSharedAnchorFail ??= new Map());

/** 공통 원고에 넣는 이슈 수(회원 이슈 분석과 같게 넷까지) */
const SHARED_MAX_ISSUES = 4;
/** 공통 원고를 못 썼으면 이만큼 지나 다시 해 본다(그동안은 회원마다 예전 방식, 실패한 루나를 사람마다 다시 부르지 않게) */
const SHARED_RETRY_MS = 10 * 60_000;
/** 대표를 고를 때 차례로 해 보는 회원 수(그 회원의 소식을 못 읽으면 다음 회원) */
const SHARED_CANDIDATES = 3;

const okParagraphs = (p: unknown): p is string[] => Array.isArray(p) && p.length > 0 && p.every((x) => typeof x === 'string');

/** 저장된 공통 원고. 없으면 null, 표를 못 읽으면(마이그레이션 전) undefined */
async function readShared(date: string, slot: 'am' | 'pm'): Promise<SharedAnchor | null | undefined> {
  const { data, error } = await db.from('briefing_anchors').select('data').eq('date', date).eq('slot', slot).maybeSingle();
  if (error) {
    console.warn('[anchor] 공통 원고 읽기 실패', error.message);
    return undefined;
  }
  const a = (data as { data?: SharedAnchor } | null)?.data;
  // 12-19 전에 쓴 주말 원고의 '토요일 출근길 경제 브리핑'도 '오전'으로(음성은 글이 바뀌면 새로 만든다)
  return a && okParagraphs(a.paragraphs) ? { ...a, paragraphs: slotWords(a.paragraphs, slotName(slot, date), isWeekendDate(date)), topics: Array.isArray(a.topics) ? a.topics : [] } : null;
}

/**
 * 직전 공통 원고의 약속과 그 답(kept), 이번 원고가 할 약속(next). 결과를 찾지 못한 약속은 broken(관리자 종에 '못 고침'으로).
 * 못 읽으면 약속도 답도 없이 쓴다(원고가 먼저)
 */
async function promisesOf(date: string, slot: 'am' | 'pm'): Promise<{ next: NextPromise | null; kept?: BriefingScriptInput['kept']; broken?: string }> {
  try {
    const week = weekStart(date);
    const before = slot === 'am' ? { date: addDays(date, -1), slot: 'pm' as const } : { date, slot: 'am' as const };
    const [{ data, error }, releases, prev] = await Promise.all([
      db.from('report_outlooks').select('start_date,events:data->events,results:data->results').in('start_date', [addDays(week, -7), week]),
      usReleaseDates(date).catch(() => []),
      readShared(before.date, before.slot),
    ]);
    if (error) throw new Error(error.message);
    const outlooks = (data ?? []) as unknown as Pick<Outlook, 'events' | 'results'>[];
    const next = promiseOf(date, slot, outlooks, releases);
    const promise = prev?.promise;
    if (!promise) return { next };
    const kept = keptOf(promise, slot, outlooks, Math.min(Date.now(), Date.parse(`${date}T${BRIEFING_TIMES[slot]}:00+09:00`)));
    return kept ? { next, kept } : { next, broken: promise.name };
  } catch (e) {
    console.warn('[anchor] 예고·약속을 못 읽음', String((e as Error)?.message ?? e).slice(0, 120));
    return { next: null };
  }
}

const idsOf = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isFinite(n)) : []);

/**
 * 공통 원고 재료. 그 브리핑의 이슈 분석을 모두 보고, 이슈(흐름의 대표 소식)마다 받은 회원 수를 센다.
 * 많이 받은 이슈를 가장 많이 가진 회원을 대표로 골라 그 회원의 흐름과 소식으로 쓰되,
 * - 이슈는 둘 이상이 받은 것만(혼자 받은 이슈는 그 회원 관심 때문일 수 있다). 회원이 하나뿐이거나 둘 넘게 안 남으면 그 회원 흐름 그대로
 * - 흐름에서는 이슈 부분(제목·핵심·사실·근거·숫자·다음에 볼 것, lib/insight-rules.ts ISSUE_CARD_KEYS)만. 나에게 미치는 의미는 넣지 않는다. 큰 제목은 모두 같을 때만
 * - 내 관심 링크 소식(그 링크를 넣은 회원만 받는다)은 소식에서도 이슈에서도 뺀다
 * 시험(scripts/shared-anchor-try.ts)도 같은 재료를 쓴다
 */
export async function sharedInput(date: string, slot: 'am' | 'pm'): Promise<Omit<SharedAnchor, 'v' | 'paragraphs' | 'at' | 'promise'> & { input: BriefingScriptInput; periods: IndexPeriod[]; cells?: ScriptReview['cells']; next: NextPromise | null; broken?: string } | null> {
  const periodsJob = indexPeriods(date, slot === 'pm').catch(() => [] as IndexPeriod[]);
  const promisesJob = promisesOf(date, slot);
  const { data, error } = await db
    .from('briefing_insights')
    .select('user_id,headline:data->>headline,f0:data->flows->0->ids,f1:data->flows->1->ids,f2:data->flows->2->ids,f3:data->flows->3->ids,f4:data->flows->4->ids')
    .eq('date', date)
    .eq('slot', slot);
  if (error) throw new Error(`briefing_insights: ${error.message}`);
  const rows = ((data ?? []) as Record<string, unknown>[])
    .map((r) => ({ userId: String(r.user_id), headline: typeof r.headline === 'string' ? r.headline : '', keys: [r.f0, r.f1, r.f2, r.f3, r.f4].map(idsOf).filter((a) => a.length).map((a) => a[0]!) }))
    .filter((r) => r.keys.length >= 2);
  if (!rows.length) return null;
  const pop = new Map<number, number>();
  for (const r of rows) for (const k of new Set(r.keys)) pop.set(k, (pop.get(k) ?? 0) + 1);
  const top = new Set([...pop].sort((a, b) => b[1] - a[1]).slice(0, SHARED_MAX_ISSUES).map(([k]) => k));
  const score = (r: (typeof rows)[number]) => [r.keys.filter((k) => top.has(k)).length, r.keys.reduce((n, k) => n + (pop.get(k) ?? 0), 0)] as const;
  const ranked = [...rows].sort((a, b) => score(b)[0] - score(a)[0] || score(b)[1] - score(a)[1]);
  const min = rows.length > 1 ? 2 : 1;
  // 공통 브리핑(2026-12-24)부터 큰 제목도 모두 같다. 전엔 회원마다 달라 비워 두었는데 그대로 남아 원고가 화면 제목과 다른 이야기로 열렸다(2026-12-27).
  // 절반 넘게 같은 제목을 받았을 때만 넣는다(회원마다 다른 날의 원고를 다시 쓸 땐 예전처럼 비운다)
  const heads = new Map<string, number>();
  for (const r of rows) if (r.headline) heads.set(r.headline, (heads.get(r.headline) ?? 0) + 1);
  const headline = [...heads].find(([, n]) => n * 2 > rows.length)?.[0] ?? '';
  for (const cand of ranked.slice(0, SHARED_CANDIDATES)) {
    const [row, profile] = await Promise.all([readRow(cand.userId, date, slot), loadProfile(cand.userId, { provider: 'google', email: null, avatarUrl: null, demo: false })]);
    if (!row?.flows?.length || !profile) continue;
    const all = (await pastBriefingItems(profile, date, slot)) ?? [];
    const linkIds = new Set(all.filter((i) => isLinkTopicId(i.topicId)).map((i) => i.clusterId));
    const items = all.filter((i) => !linkIds.has(i.clusterId));
    if (items.length < 2) continue;
    const flows = row.flows.filter((f) => f.ids?.length && !f.ids.every((id) => linkIds.has(id)));
    const common = flows.filter((f) => (pop.get(f.ids[0]!) ?? 0) >= min);
    // 차례는 받은 회원이 많은 이슈부터(대표 회원 화면 차례를 따르면 그 회원만 맨 위에 둔 이슈로 시작했다: 12-08 퇴근길 페이코 유출, 34명 중 1명만 맨 위)
    const chosen = (common.length >= 2 ? common : flows)
      .map((f, k) => ({ f, k, n: pop.get(f.ids[0]!) ?? 0 }))
      .sort((a, b) => b.n - a.n || a.k - b.k)
      .map((x) => x.f)
      .slice(0, SHARED_MAX_ISSUES);
    if (!chosen.length) continue;
    const periods = await periodsJob;
    const week = periodLine(periods);
    const { next, kept, broken } = await promisesJob;
    const cells = row.review?.trust;
    return {
      periods,
      next,
      ...(broken ? { broken } : {}),
      ...(cells?.total ? { cells: { total: cells.total, confirmed: cells.confirmed } } : {}),
      input: {
        dateLabel: dateLabel(date),
        slotLabel: slotName(slot, date),
        ...(isMarketClosedDate(date) ? { marketClosed: true } : boardOf(date, slot, row, periods)),
        ...usDayOf(date, slot),
        ...avoidOf(row),
        ...(await carryOf(date, slot, items)),
        ...(kept ? { kept } : {}),
        ...closeOf(date, slot, periods, row),
        ...(await stocksOf(date, slot)),
        ...(week ? { week } : {}),
        ...(await calendarOf(date, slot, row.ops)),
        headline,
        ...todayOf(slot, row),
        issues: chosen.map((f) => ({
          title: f.title,
          claim: f.claim,
          fact: f.fact,
          reasons: f.reasons,
          figure: f.figure,
          watch: (f.watch ?? []).map((text, k) => ({ text, date: f.watchDates?.[k] || undefined })),
        })),
        items: items.map((i) => withoutHousing(plainItem(i, date))).map((i) => ({ title: i.title, short: i.short, body: i.body })),
      },
      // 원고가 오늘 국내 증시를 앞두고 볼 것부터 말하는 출근길은 탭 제목도 그것부터('오늘 국내 증시부터 …까지')
      topics: todayOf(slot, row).today ? ['오늘 국내 증시', ...topicsOf(chosen)].slice(0, 2) : topicsOf(chosen),
      ids: chosen.map((f) => f.ids[0]!),
      rows: rows.length,
    };
  }
  return null;
}

/**
 * 그날 그 브리핑(출근길·퇴근길)의 공통 앵커 원고. 저장된 것이 있으면 그것을, 없으면 써서 저장한다(먼저 적은 것이 남고 모두 그것을 쓴다).
 * 표가 없거나(마이그레이션 전) 못 쓰면 null: 부르는 쪽이 회원마다 쓰는 예전 방식으로 간다
 */
export async function sharedAnchor(date: string, slot: 'am' | 'pm'): Promise<SharedAnchor | null> {
  const key = `${date}:${slot}`;
  const running = sharedInflight.get(key);
  if (running) return running;
  const job = (async (): Promise<SharedAnchor | null> => {
    const saved = await readShared(date, slot);
    if (saved !== null) return saved ?? null;
    const failed = sharedFailedAt.get(key);
    if (failed && Date.now() - failed < SHARED_RETRY_MS) return null;
    const built = await sharedInput(date, slot);
    const draft = built ? await writeScript(built.input) : null;
    if (!built || !draft) {
      sharedFailedAt.set(key, Date.now());
      return null;
    }
    // 음성을 만들기 전에 자료와 견줘 틀린 문장만 고치거나 뺀다(못 하면 쓴 그대로)
    const source = briefingScriptPrompt(built.input);
    const day = dayLine(date, slot === 'pm');
    const rates = await ratesNow(date);
    const { paragraphs: reviewed, review } = await reviewScript(draft, source, day, { periods: built.periods, rates });
    // 공식 발표 날짜는 한국 날짜로(2026-12-27, 12-26 오후 원고가 의사록을 30일이라고 읽었다)
    const releases = await usReleaseDates(date);
    const polish = (list: string[]) => weekNotStreakAll(list.map((p) => alignOfficialDates(p, date, releases)).map((p) => (slot === 'am' ? tonightUs(p) : p)));
    // 신뢰 점수(2026-12-27): 문장마다 소식에 근거가 있는지 재고, 없는 문장은 고치거나 뺀다. 점수는 관리자 종에만
    const ground = await groundScript(polish(reviewed), [scriptGround(built.input), '[이레 안에 나올 공식 숫자]', ...officialWeek(date, releases)].join('\n'), source, day, { periods: built.periods, rates });
    // 검수가 고쳐 쓴 문장에 간밤 마감과 반대로 말한 반도체주·종목이나 오늘 증시 예상이 다시 들어왔으면 뺀다
    const told = withoutCall(withNight(ground.notes.length ? polish(ground.paragraphs) : ground.paragraphs, nightFor(built.input)), built.input.today);
    // 예고했던 결과라고 짚는 말과 맺음말 앞의 약속은 검수가 다 끝난 글에 서버가 붙인다(lib/anchor-promise.ts)
    const paragraphs = withPromise(withKept(told, built.input.kept), date, slot, built.next);
    review.notes.push(...ground.notes);
    review.trust = ground.trust;
    if (built.cells) review.cells = built.cells;
    // 다시 써도 첫마디가 큰 제목과 다르면 원고는 그대로 내보내고 관리자 종에 '못 고침'으로 남긴다(admin-alerts reviewNotices)
    if (opensElsewhere(paragraphs, built.input.headline, built.input.issues[0]?.title)) {
      const lead = sentencesOf(paragraphs.join(' '))[1] ?? '';
      review.notes.push({ key: '원고 첫마디', kind: 'logic', problem: `큰 제목 '${built.input.headline}'과 다른 이야기로 시작`.slice(0, 80), before: lead, action: 'kept' });
    }
    // 꼭 전할 소식이 끝까지 빠졌으면 관리자 종에
    for (const x of unsaidCarry(paragraphs, built.input.carry)) if (x.why === 'missing') review.notes.push({ key: '원고 꼭 전할 소식', kind: 'logic', problem: '바뀐 소식·놓친 소식이 원고에 없음', before: x.title, action: 'kept' });
    // 약속한 결과를 못 찾았거나 원고에 끝내 안 들어갔으면 관리자 종에
    const unkept = built.broken ?? (missesKept(told, built.input.kept) ? built.input.kept!.name : null);
    if (unkept) review.notes.push({ key: '원고 예고한 결과', kind: 'logic', problem: built.broken ? '직전 브리핑이 약속한 결과를 못 찾음' : '직전 브리핑이 약속한 결과가 원고에 없음', before: unkept, action: 'kept' });
    const promise = built.next ? { promise: { name: built.next.name, date: built.next.date } } : {};
    const anchor: SharedAnchor = { v: VERSION, paragraphs, topics: built.topics, ids: built.ids, rows: built.rows, at: new Date().toISOString(), review, ...promise };
    const { error } = await db.from('briefing_anchors').upsert({ date, slot, data: anchor }, { onConflict: 'date,slot', ignoreDuplicates: true });
    if (error) {
      console.error('[anchor] 공통 원고 저장 실패', error.message);
      return anchor;
    }
    console.log(`[anchor] 공통 원고 ${date} ${slot} 이슈 ${built.ids.length}개(회원 ${built.rows}명 기준) ${paragraphs.join('').length}자`);
    // 동시에 다른 곳이 먼저 적었으면 그것을 쓴다(모두 같은 원고, 같은 음성 파일)
    return (await readShared(date, slot)) || anchor;
  })()
    .catch((e) => {
      console.warn('[anchor] 공통 원고 실패', String((e as Error)?.message ?? e).slice(0, 160));
      sharedFailedAt.set(key, Date.now());
      return null;
    })
    .finally(() => sharedInflight.delete(key));
  sharedInflight.set(key, job);
  return job;
}

/**
 * 이미 써 둔 공통 원고와 만들어 둔 전체 음성을 읽기만 한다(가입 페이지, lib/server/join-alert.ts). 원고도 음성도 새로 만들지 않는다.
 * 음성은 여자 앵커부터, Premium 목소리부터 찾는다
 */
export async function savedAnchor(date: string, slot: 'am' | 'pm'): Promise<{ paragraphs: string[]; audio: { key: string; voice: Voice } | null } | null> {
  const saved = await readShared(date, slot);
  if (!saved) return null;
  const engines = premiumTts === basicTts ? [basicTts] : [premiumTts, basicTts];
  for (const engine of engines) {
    for (const voice of ['f', 'm'] as const) {
      const key = audioKey(saved.paragraphs, voice, engine);
      if (await audioStore.exists(key).catch(() => false)) return { paragraphs: saved.paragraphs, audio: { key, voice } };
    }
  }
  return { paragraphs: saved.paragraphs, audio: null };
}

/** 그 회원 줄에 예전 방식으로 이미 써 둔 원고(공통 원고 전에 만든 것, 다시 쓰지 않고 그대로 쓴다) */
function ownSaved(row: Row['data'], date: string, slot: 'am' | 'pm'): string[] | null {
  // 주말 원고인데 '출근길·퇴근길'로 쓴 것(2026-12-06 오전·오후로 바꾸기 전, 12-19 예시 탓에 다시 나옴)은 그 말만 '오전·오후'로 바꿔 쓴다
  return row?.anchor?.v === VERSION && row.anchor.paragraphs.length ? slotWords(row.anchor.paragraphs, slotName(slot, date), isWeekendDate(date)) : null;
}

/**
 * 그 브리핑의 앵커 원고와 탭 제목 이슈 둘. 그 회원 줄에 이미 써 둔 원고가 있으면 그것(Premium 원고, 공통 원고 전에 만든 Free 원고).
 * Premium(체험 포함)은 그 회원 이슈 분석으로 쓴다(못 쓰면 공통 원고라도). Free는 공통 원고(못 쓰면 예전처럼 그 회원 것).
 * 공통 브리핑(core/sections COMMON_BRIEFING, 2026-12-24 사용자 '전부 공통으로 바꾸고 부동산 빼줘')이면 Premium도 공통 원고 전체를 듣는다
 * (원고는 브리핑마다 하나, 음성은 원고·목소리마다 하나라 Premium 수만큼 늘지 않는다). 공통 원고를 못 쓰면 Free처럼 그 회원 것.
 * 원고를 못 쓰면 paragraphs가 null. items를 주면(오늘 화면이 이미 읽은 소식) 그 회원 원고를 쓸 때 다시 읽지 않는다
 */
export async function anchorBriefing(profile: Profile, date: string, slot: 'am' | 'pm', items?: FeedItem[]): Promise<{ paragraphs: string[] | null; topics: string[] }> {
  const row = await readRow(profile.id, date, slot);
  const own = ownSaved(row, date, slot);
  if (own) return { paragraphs: own, topics: topicsOf(row?.flows) };
  const flows = row?.flows?.length ? row.flows : null;
  const personal = profile.limits.audio && !COMMON_BRIEFING;
  if (personal && flows) {
    const paragraphs = await ownScript(profile, date, slot, items);
    if (paragraphs) return { paragraphs, topics: topicsOf(flows) };
  }
  const shared = await sharedAnchor(date, slot);
  if (shared) return { paragraphs: shared.paragraphs, topics: shared.topics };
  if (!personal && flows) return { paragraphs: await ownScript(profile, date, slot, items), topics: topicsOf(flows) };
  return { paragraphs: null, topics: [] };
}

/** 그 브리핑의 앵커 원고(anchorBriefing의 원고만) */
export async function anchorScript(profile: Profile, date: string, slot: 'am' | 'pm', items?: FeedItem[]): Promise<string[] | null> {
  return (await anchorBriefing(profile, date, slot, items)).paragraphs;
}

/**
 * 그 회원 이슈 분석과 소식으로 원고를 써서 그 회원 줄에 저장한다. 분석이 없거나 소식이 2개 미만이면 null.
 * Premium 원고. Free는 공통 원고를 못 쓸 때만(표가 아직 없음·실패)
 */
async function ownScript(profile: Profile, date: string, slot: 'am' | 'pm', items?: FeedItem[]): Promise<string[] | null> {
  const key = `${profile.id}:${date}:${slot}`;
  const running = scriptInflight.get(key);
  if (running) return running;
  const job = (async () => {
    const row = await readRow(profile.id, date, slot);
    const own = ownSaved(row, date, slot);
    if (own) return own;
    const input = await anchorInput(profile, date, slot, items, row);
    if (!input) return null;
    const paragraphs = await writeScript(input);
    if (!paragraphs) return null;
    // 그 사이 결과 알림·연 표시(marks)가 바뀌었을 수 있어 다시 읽어 합친다(앵커만 더한다)
    const latest = await readRow(profile.id, date, slot);
    // 다른 곳이 그사이 먼저 써 두었으면 그것을 쓴다(먼저 적은 것이 남는다). Premium은 앱을 열 때 만들어서(2026-12-08) 오늘 화면을 연 뒤 만들기와
    // 플레이어의 원고·음성 요청이 다른 서버에서 동시에 쓸 수 있다: 서로 다른 원고를 쓰면 화면 원고와 들리는 음성이 어긋난다
    const first = ownSaved(latest, date, slot);
    if (first) return first;
    if (latest) {
      const funds = input.issues.map((i) => i.fund).filter((x): x is string => !!x);
      const anchor: Anchor = { v: VERSION, paragraphs, at: new Date().toISOString(), ...(funds.length ? { funds } : {}) };
      const { error } = await db.from('briefing_insights').update({ data: { ...latest, anchor } }).eq('user_id', profile.id).eq('date', date).eq('slot', slot);
      if (error) console.error('[anchor] 원고 저장 실패', error.message);
      else return ownSaved(await readRow(profile.id, date, slot), date, slot) ?? paragraphs;
    }
    return paragraphs;
  })().finally(() => scriptInflight.delete(key));
  scriptInflight.set(key, job);
  return job;
}

function audioKey(script: readonly string[], voice: Voice, engine: TtsEngine): string {
  const hash = createHash('sha256')
    .update(JSON.stringify({ v: VERSION, script, voice, style: ANCHOR_STYLE, engine: engine.id, model: engine.model, voiceId: engine.voiceId(voice) ?? null, version: engine.version ?? null }))
    .digest('hex')
    .slice(0, 24);
  return `audio/anchor/${hash}.mp3`;
}

async function synth(script: readonly string[], voice: Voice, engine: TtsEngine, key: string, userId: string | null): Promise<string> {
  const speech = await engine.client.speak({ model: engine.model, persona: PERSONA, voice, lines: script.map((text) => ({ text })), styleExtra: ANCHOR_STYLE });
  if (speech.bitsPerSample !== 16) throw new Error('16비트 PCM만 MP3로 바꿀 수 있어요');
  const mp3 = encodeMp3(withTrailingSilence(speech.pcm, speech.sampleRate, 16, SEGMENT_TAIL_MS), speech.sampleRate);
  await audioStore.put(key, mp3, 'audio/mpeg');
  await recordUse(userId, 'voice');
  console.log(`[anchor] ${voice} ${engine.id} ${Math.round(speech.durationMs / 1000)}초 ${Math.round(mp3.length / 1024)}KB ${key}`);
  return key;
}

/**
 * 앵커 브리핑 음성 파일의 저장소 키. 없으면 만든다(tier premium은 Premium 목소리 + 앵커 말투, 실패하면 기본 목소리. basic은 Free 기본 목소리로만).
 * tier는 core/briefing-script anchorVoice로 정한다(Free 퇴근길만 basic, 2027-01-02). 1분 긴급 브리핑(lib/server/urgent.ts)은 전처럼 Premium 목소리.
 * 키는 원고·목소리 해시라 공통 원고(sharedAnchor)면 같은 목소리끼리 한 파일을 같이 듣는다. userId는 새로 만든 음성 기록(미리 만들기는 null)
 */
export async function anchorAudioObject(script: readonly string[], voice: Voice, userId: string | null, tier: AnchorVoice = 'premium'): Promise<string> {
  const engine = await ttsEngineFor(tier === 'premium');
  const key = audioKey(script, voice, engine);
  if (await audioStore.exists(key)) return key;
  const running = audioInflight.get(key);
  if (running) return running;
  const job = (async () => {
    try {
      return await synth(script, voice, engine, key, userId);
    } catch (e) {
      if (engine === basicTts) throw e;
      console.warn(`[anchor] Premium 목소리 실패, 기본 목소리로: ${String((e as Error)?.message ?? e).slice(0, 160)}`);
      const basicKey = audioKey(script, voice, basicTts);
      return (await audioStore.exists(basicKey)) ? basicKey : synth(script, voice, basicTts, basicKey, userId);
    }
  })().finally(() => audioInflight.delete(key));
  audioInflight.set(key, job);
  return job;
}

/**
 * 앵커 브리핑을 다 듣고 오늘 소식으로 넘어갈 때 앵커가 하는 말(2026-12-08 사용자 '다음은 오늘 소식입니다. 라고하자', '문장 앞 뒤 쉬는 듯한 텀은 둬야해. 자연스럽게').
 * 앵커 브리핑과 같은 목소리·말투로 목소리마다 한 번만 만들어 저장한다(말투를 바꾸면 키가 바뀌어 새로 만든다). Free 퇴근길은 앵커가 기본 목소리라 이 말도 기본 목소리로(2027-01-02).
 * 앞뒤 쉼은 파일 안에 넣는다: 화면을 끈 채로는 타이머로 쉬는 동안 앱이 잠들어 오늘 소식이 안 나올 수 있다(components/providers/AnchorProvider.tsx)
 */
export const BRIDGE_TEXT = '다음은 오늘 소식입니다.';
const BRIDGE_VERSION = 1;
/** 앞 쉼. 앵커 음성 끝에 이미 무음 1초(SEGMENT_TAIL_MS)가 있어 짧게 둔다 */
const BRIDGE_LEAD_MS = 400;
/** 뒤 쉼. 이어서 첫 소식이 열리는 시간(미리 만들어 둔 파일, 1초 안팎)이 더해진다 */
const BRIDGE_TAIL_MS = 900;
/** 이보다 길면 대본대로 읽지 않은 것으로 본다(짧은 글은 지어내 읽을 수 있다, core gemini.ts ttsRuns 설명) */
const BRIDGE_MAX_SPEECH_MS = 5000;
const bridgeInflight = new Map<string, Promise<string>>();

/** 넘어가는 말 음성 파일의 저장소 키. 없으면 만든다. 그 앵커 브리핑의 목소리(tier)로만(못 만들면 던진다: 앵커와 다른 목소리로 이어 붙이지 않는다) */
export async function bridgeAudioObject(voice: Voice, userId: string | null, tier: AnchorVoice = 'premium'): Promise<string> {
  const engine = tier === 'premium' ? premiumTts : basicTts;
  const hash = createHash('sha256')
    .update(JSON.stringify({ v: BRIDGE_VERSION, text: BRIDGE_TEXT, voice, style: ANCHOR_STYLE, engine: engine.id, model: engine.model, voiceId: engine.voiceId(voice) ?? null, lead: BRIDGE_LEAD_MS, tail: BRIDGE_TAIL_MS }))
    .digest('hex')
    .slice(0, 32);
  const key = `audio/anchor/bridge-${hash}.mp3`;
  if (await audioStore.exists(key)) return key;
  const running = bridgeInflight.get(key);
  if (running) return running;
  const job = (async () => {
    const speech = await engine.client.speak({ model: engine.model, persona: PERSONA, voice, lines: [{ text: BRIDGE_TEXT }], styleExtra: ANCHOR_STYLE });
    if (speech.bitsPerSample !== 16) throw new Error('16비트 PCM만 MP3로 바꿀 수 있어요');
    const rate = speech.sampleRate;
    const said = trimSilence(speech.pcm, rate, 30);
    const saidMs = (said.length / (rate * 2)) * 1000;
    if (saidMs > BRIDGE_MAX_SPEECH_MS) throw new Error(`넘어가는 말이 너무 길어요(${Math.round(saidMs / 100) / 10}초)`);
    const silence = (ms: number) => Math.round((rate * ms) / 1000) * 2;
    const pcm = new Uint8Array(silence(BRIDGE_LEAD_MS) + said.length + silence(BRIDGE_TAIL_MS));
    pcm.set(said, silence(BRIDGE_LEAD_MS));
    await audioStore.put(key, encodeMp3(pcm, rate), 'audio/mpeg');
    await recordUse(userId, 'voice');
    console.log(`[anchor] 넘어가는 말 ${voice} ${engine.id} ${(saidMs / 1000).toFixed(1)}초 ${key}`);
    return key;
  })().finally(() => bridgeInflight.delete(key));
  bridgeInflight.set(key, job);
  return job;
}

/** 브리핑을 만든 지 이 시간 안의 사람만 미리 만든다 */
const RECENT_MS = 3 * 3600_000;
/** 한 사람(원고 루나 두 번 + 음성 합성)에 드는 시간(여유 포함), 목소리별. 마감까지 이보다 적게 남으면 그 사람은 시작하지 않는다. 기본 목소리는 3분 원고도 한두 요청(요청마다 60초 안)이라 더 짧다 */
const PER_USER_MS: Record<AnchorVoice, number> = { premium: 90_000, basic: 60_000 };
const MAX_PER_RUN = 24;
const PARALLEL = 3;
/** Free: 최근 이만큼 안에 온 사람(알림을 받는 사람은 더 넓게, 알림을 누르면 앵커 쪽이 먼저 열린다) */
const FREE_ACTIVE_DAYS = 2;
const FREE_NOTIFIED_ACTIVE_DAYS = 6;

/**
 * 배송 직후(app/api/cron/deliveries): 오늘 브리핑을 받은 Premium의 앵커 원고와 음성을 미리 만든다(누르면 바로 나오게, 사용자 '비용보다 사용성').
 * Free는 원고와 음성을 만든다(2026-12-05 미리 듣기 첫머리 → 출근길 2026-12-25·퇴근길 2027-01-02부터 전체). Premium이 먼저다.
 * 2026-12-07 넓힘(사용자 '위에 고칠것 전부 다 고쳐' — 서비스 핵심 점검 4번): 알림을 받는 Free 약 19명 중 대부분이 누를 때 만들어
 * 원고만 14초쯤 기다렸다(최근 2일 안에 온 사람·한 번에 6명·한 명씩). 이제 알림을 받는 Free는 최근 7일 안에 온 사람까지 만든다.
 * 2026-12-08 Free는 브리핑마다 공통 원고 하나(sharedAnchor)로 목소리별 음성 하나씩. 공통 원고를 못 쓴 브리핑의 Free만 예전처럼 사람마다 만든다.
 * 같은 날 Premium은 미리 만들지 않는다(사용자 '개별로 만들어놨는데 안들어올수도있잖아? 미리 만들지말고 앱 실행했을때 안만들어져있으면 만들게하자'): 앱을 열 때 만든다.
 * 오늘의 흐름(이슈 분석)이 있어야 쓴다(prewarmInsights 뒤에 돈다. 알림을 받는 사람은 알림 문구를 만들 때 흐름이 생긴다). 이미 원고와 음성이 있으면 건너뛴다. 못 한 것은 다음 실행이나 누를 때 만든다
 */
export async function prewarmAnchors(deadline: number): Promise<{ candidates: number; made: number; failed: number }> {
  const out = { candidates: 0, made: 0, failed: 0 };
  const date = kstDate();
  const { data: jobs, error } = await db
    .from('delivery_jobs')
    .select('user_id,slot,status')
    .eq('date', date)
    // 알림을 끈 사람(muted)도(2026-12-06, 이슈 분석 미리 만들기와 같게). 알림 시각 전에 미리 본 사람(seen)도(2026-12-08 알림 시각 고르기: 전엔 ready였다)
    .in('status', ['ready', 'sending', 'sent', 'no_device', 'muted', 'seen', 'weekend'])
    .gte('built_at', new Date(Date.now() - RECENT_MS).toISOString());
  if (error || !jobs?.length) return out;
  const rows = jobs as { user_id: string; slot: 'am' | 'pm' | null; status: string }[];
  const ids = [...new Set(rows.map((r) => r.user_id))];
  const [{ data: people }, { data: visits }] = await Promise.all([
    db.from('profiles').select('id,plan,premium_until,voice').in('id', ids),
    db.from('visits').select('user_id,date').in('user_id', ids).gte('date', addDays(date, -FREE_NOTIFIED_ACTIVE_DAYS)),
  ]);
  const list = (people ?? []) as { id: string; plan: string | null; premium_until: string | null; voice: string | null }[];
  const premium = new Set(list.filter((p) => p.plan === 'plus' && (!p.premium_until || Date.parse(p.premium_until) > Date.now())).map((p) => p.id));
  const voiceOf = new Map(list.map((p) => [p.id, (p.voice === 'm' ? 'm' : 'f') as Voice]));
  const lastVisit = new Map<string, string>();
  for (const v of (visits ?? []) as { user_id: string; date: string }[]) if ((lastVisit.get(v.user_id) ?? '') < v.date) lastVisit.set(v.user_id, v.date);
  const recent = addDays(date, -FREE_ACTIVE_DAYS);
  // 알림을 받는(받을) 사람: 보냈거나 보낼 차례(ready·sending). 알림을 끈 사람(muted)·기기 없음은 최근 2일 안에 온 사람만
  const freeWanted = (r: (typeof rows)[number]) => {
    const last = lastVisit.get(r.user_id);
    if (!last) return false;
    return last >= recent || ['ready', 'sending', 'sent'].includes(r.status);
  };
  // Free(최근에 온 사람부터). Premium은 앱을 열 때 만든다
  const free = rows.filter((r) => !premium.has(r.user_id) && freeWanted(r)).sort((a, b) => (lastVisit.get(b.user_id) ?? '').localeCompare(lastVisit.get(a.user_id) ?? ''));
  out.candidates = free.length;
  if (!out.candidates) return out;
  // 넘어가는 말(목소리마다 한 번만 만든다. 이미 있으면 저장소 확인 네 번). Premium 것과 Free 퇴근길 것
  await Promise.all(
    (['premium', 'basic'] as const).flatMap((tier) =>
      (['f', 'm'] as const).map((v) => bridgeAudioObject(v, null, tier).catch((e) => console.warn('[anchor] 넘어가는 말 실패', v, tier, String((e as Error)?.message ?? e).slice(0, 160)))),
    ),
  );
  // Free: 브리핑(출근길·퇴근길)마다 공통 원고 하나 → 받을 사람들 목소리별 전체 음성 하나씩(api/briefing/anchor-audio가 트는 파일과 같다).
  // 출근길은 Premium이 듣는 파일과 같고, 퇴근길은 Free 기본 목소리(core/briefing-script anchorVoice)
  const fallback: typeof free = [];
  const freeShared = async () => {
    for (const slot of [...new Set(free.map((t) => t.slot ?? 'am'))]) {
      const mine = free.filter((t) => (t.slot ?? 'am') === slot);
      const shared = await sharedAnchor(date, slot);
      if (!shared) {
        fallback.push(...mine);
        continue;
      }
      for (const voice of new Set(mine.map((t) => voiceOf.get(t.user_id) ?? 'f'))) {
        const tier = anchorVoice(false, slot);
        if (deadline - Date.now() < PER_USER_MS[tier]) break;
        try {
          await anchorAudioObject(shared.paragraphs, voice, null, tier);
          out.made++;
        } catch (e) {
          out.failed++;
          console.warn('[anchor] 공통 음성 미리 만들기 실패', String((e as Error)?.message ?? e).slice(0, 160));
        }
      }
    }
  };
  await freeShared();
  // 공통 원고를 못 쓴 브리핑의 Free는 예전처럼 사람마다(남은 시간 안에서)
  if (fallback.length) await prewarmEach(fallback.slice(0, MAX_PER_RUN), premium, date, deadline, out);
  console.log(`[anchor] 미리 만들기 ${out.made}개(Free ${free.length}명 공통${fallback.length ? `, 공통 원고 못 써 예전 방식 ${fallback.length}명` : ''})${out.failed ? `, 실패 ${out.failed}` : ''}`);
  return out;
}

/** 사람마다 원고와 음성을 만든다(공통 원고를 못 쓴 브리핑의 Free). 셋씩 함께 */
async function prewarmEach(targets: { user_id: string; slot: 'am' | 'pm' | null }[], premium: Set<string>, date: string, deadline: number, out: { made: number; failed: number }): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < targets.length) {
      const t = targets[next]!;
      if (deadline - Date.now() < PER_USER_MS[anchorVoice(premium.has(t.user_id), t.slot)]) break;
      next++;
      try {
        const profile = await loadProfile(t.user_id, { provider: 'google', email: null, avatarUrl: null, demo: false });
        if (!profile) continue;
        const script = await anchorScript(profile, date, t.slot ?? 'am');
        if (!script) continue;
        await anchorAudioObject(script, profile.voice, profile.id, anchorVoice(profile.limits.audio, t.slot));
        out.made++;
      } catch (e) {
        out.failed++;
        console.warn('[anchor] 미리 만들기 실패', String((e as Error)?.message ?? e).slice(0, 160));
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

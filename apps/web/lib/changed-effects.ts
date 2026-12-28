// 앞서 전한 것이 바뀐 소식(core/feed develop CarryNote changed)의 제목이 자료보다 한 발 더 나가지 않게 한다(2026-12-28 사용자 '남은 것도 개선해봐').
// 지시(insight-rules carryRules)로 먼저 막고, 그래도 나온 것을 AI 답을 받은 바로 뒤 여기서 뗀다. 테스트: __tests__/changed-effects.test.ts
import { headlineFlow, sharedWords } from '@maengo/core/briefing-script';
import type { CarryNote } from '@maengo/core/feed';

/** AI 답에서 여기서 보는 칸 */
interface Drafted {
  flows?: unknown;
  headline?: unknown;
  headlineIdeas?: unknown;
  push?: unknown;
  pushIdeas?: unknown;
}
/** 견줄 소식 글 */
interface Told {
  clusterId: number;
  title: string;
  short: string;
  body: readonly string[];
}

/** 일이 어떻게 됐는지를 단정하는 말. 바뀐 소식의 제목에 자료 없이 붙으면 없던 결과가 된다 */
const OUTCOME = /제동|무산|백지화|폐기|봉합|해소|좌초|파국|급물살|물꼬|돌파구|일단락|현실화|본격화|전면전|보복|퇴출|무력화|완화|덜[어고]|덜었|청신호|적신호|탄력|누그러|풀려|풀렸|막혀|막혔|호재|악재|수혜|한풀|꺾[여였인]|걷[혀혔힌]|가라앉|사그라|잦아들|한시름|우려 뒤집/g;
/** 분위기를 말하는 말. 제목에 늘 쓰는 말이라(사용자가 바란 말투) 같은 쪽으로 실제로 움직인 등락이 함께 있으면 둔다. '뉴욕 증시 상승, 국내 증시 휘청'은 휘청일 등락이 없다 */
const MOOD_UP = /안도|숨통|진정|반색|훈풍|온기/g;
const MOOD_DOWN = /찬바람|휘청|직격탄/g;
/** 실제 등락. '연말 반등 기대'처럼 앞날을 말한 것은 등락이 아니다 */
const NOT_AHEAD = '(?!\\s?(?:기대|전망|가능|우려|예상|여지))';
const WENT_UP = new RegExp(`(?:급등|상승|반등|강세|껑충|탈환|뛰어|올라|↑)${NOT_AHEAD}|\\+\\d`);
const WENT_DOWN = new RegExp(`(?:급락|하락|반락|약세|내려|떨어져|밀려|↓)${NOT_AHEAD}|[−-]\\d`);
/** 활용이 달라도 같은 말로 볼 앞부분('덜어'는 자료의 '덜었다'·'덜게'로도 뒷받침된다) */
const effectStem = (w: string) => (/^[덜풀막]/.test(w) ? w.slice(0, 1) : w);

/** 글에 있는데 자료에는 없는 결과·분위기 말 */
export function guessedEffects(text: string, source: string): string[] {
  const said = [...(text.match(OUTCOME) ?? []), ...(WENT_UP.test(text) ? [] : (text.match(MOOD_UP) ?? [])), ...(WENT_DOWN.test(text) ? [] : (text.match(MOOD_DOWN) ?? []))];
  return [...new Set(said)].filter((w) => {
    const stem = effectStem(w);
    return stem.length > 1 ? !source.includes(stem) : !new RegExp(`${stem === '덜' ? '(?:덜|덞)' : stem === '풀' ? '(?:풀[리려린렸]|풀어)' : '(?:막[히혀힌혔]|막아)'}`).test(source);
  });
}

/** 마디를 떼고 남은 앞부분이 이어지는 꼴로 끝나면('…밝히며', '…거부로') 떼지 못한다. '합의'·'증가'·'통과'·'투자'처럼 조사와 글자가 같은 명사는 끝으로 본다 */
const HANGING = /(?:며|면서|지만|는데|[다라냐]고|하고|되고|지고|하자|되자|하면|되면|에|에도|에서|에게|를|을|는|보다|까지|부터|(?<![제통경진활기])로)$/;

/**
 * 바뀐 소식(CarryNote changed)의 제목·한 줄에서 자료에 없는 결과 마디를 뗀다(2026-12-28 사용자 '남은 것도 개선해봐'): 소식은 '트럼프, 반도체 수출통제법 서명 않겠다'뿐인데
 * 연습 글 큰 제목이 '…, 수출통제안 제동'·'…, 통제 부담 덜어'로 한 발 더 나갔다. 지시(carryRules)로 막아도 가끔 나온다.
 * 떼고 남은 앞부분이 글이 되지 않거나 첫 마디부터 그런 말이면 ''(부르는 쪽이 다른 후보로). 14일치 제목 1,551개로 보면 바뀌지 않은 소식의 제목에선 1%뿐이라 여기에만 쓴다
 */
export function groundedChange(text: string, source: string): string {
  const guessed = guessedEffects(text, source);
  if (!guessed.length) return text;
  // 숫자 안의 쉼표('1,000명')에서는 가르지 않는다
  const parts = text.split(/(?:,(?!\d{3})|…)\s*/).map((x) => x.trim()).filter(Boolean);
  const at = parts.findIndex((x) => guessed.some((w) => x.includes(w)));
  const kept = parts.slice(0, at < 0 ? 0 : at).join(', ');
  return kept.length >= 8 && !HANGING.test(kept) ? kept : '';
}

/**
 * 앞서 전한 것이 바뀐 소식의 큰 제목·알림·이슈 줄에서 자료에 없는 결과를 뺀다(2026-12-28). 그 소식이 든 이슈에만:
 * 자료에 맞는 원래 제목 → 결과 마디를 뗀 제목 → 자료에 맞는 다른 후보 → 그 이슈 줄 제목 → 그 소식 제목 순으로 고른다
 * (다른 후보를 먼저 골랐더니 '미국 기술주 매수세와 규제 철회, 새해 증시 출발 들썩'처럼 흐린 제목이 됐다)
 */
export function withoutGuessedEffect<T extends Drafted>(out: T, items: readonly Told[], carry: ReadonlyMap<number, CarryNote>): T {
  const flows = Array.isArray(out.flows) ? (out.flows as Record<string, unknown>[]) : [];
  const byId = new Map(items.map((i) => [i.clusterId, i]));
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const idsOf = (f: Record<string, unknown> | undefined) => (Array.isArray(f?.ids) ? f.ids : []).map(Number);
  /** 그 이슈가 묶은 소식의 글(바뀐 소식은 앞 소식 제목까지) */
  const textOf = (f: Record<string, unknown> | undefined) =>
    idsOf(f)
      .flatMap((id) => {
        const i = byId.get(id);
        return i ? [i.title, i.short, ...i.body, carry.get(id)?.before ?? ''] : [];
      })
      .join(' ');
  /** 이슈마다 견줄 자료. 바뀐 소식이 없는 이슈는 null */
  const sources = flows.map((f) => (idsOf(f).some((id) => carry.get(id)?.kind === 'changed') ? textOf(f) : null));
  if (!sources.some((x) => x !== null)) return out;
  /** 그 이슈의 바뀐 소식 */
  const story = (f: Record<string, unknown> | undefined) => {
    const id = idsOf(f).find((x) => carry.get(x)?.kind === 'changed');
    return id === undefined ? undefined : byId.get(id);
  };
  /** 그 자리에 들어가는 길이일 때만(줄 제목 30자, 핵심 한 줄 90자). 잘린 글은 쓰지 않는다 */
  const fits = (t: string | undefined, max: number) => (t && t.length <= max ? t : '');
  const fixed = flows.map((f, k) => {
    const source = sources[k];
    if (source == null) return f;
    const next = { ...f };
    for (const key of ['title', 'claim'] as const) {
      const was = text(f[key]);
      const cut = groundedChange(was, source);
      if (was === cut) continue;
      // 떼면 글이 안 될 때: 줄 제목은 바뀐 소식의 제목으로(비우면 clean이 판단 낱말 '서명 거부'만 남겼다), 핵심 한 줄은 그 소식의 한 줄 요약으로
      const now = cut || (key === 'title' ? fits(story(f)?.title, 30) : fits(story(f)?.short, 90) || was);
      next[key] = now;
      console.warn(`[insight] 바뀐 소식 이슈 ${key}에 자료에 없는 결과`, was.slice(0, 80), '→', now === was ? '그대로' : now || '비움');
    }
    return next;
  });
  const drafted = flows.map((f) => ({ title: text(f?.title), fact: text(f?.fact) }));
  /**
   * 그 제목이 이야기하는 바뀐 이슈의 자리와 견줄 자료. 바뀐 소식과 말이 둘 넘게 겹치는 이슈를 먼저 본다: '미중 무역휴전 6개월 연장, 코스피 0.44% 상승하며 관세 리스크 해소'는
   * 첫 이슈(코스피 마감)와도 말이 겹쳐 그 이슈만 보면 놓친다. 제목이 두 이슈를 묶었으면 두 이슈의 자료를 함께 본다
   */
  const about = (t: string): { k: number; source: string } | null => {
    const lead = headlineFlow(t, drafted);
    const near = flows.map((f, k) => (sources[k] == null ? 0 : sharedWords(t, `${drafted[k]!.title} ${drafted[k]!.fact} ${story(f)?.title ?? ''}`)));
    const top = Math.max(...near);
    const k = top >= 2 ? near.indexOf(top) : sources[lead] != null ? lead : -1;
    return k < 0 ? null : { k, source: k === lead ? sources[k]! : `${sources[k]} ${textOf(flows[lead])}` };
  };
  const bad = (t: unknown) => {
    const s = text(t);
    const on = s ? about(s) : null;
    return on !== null && guessedEffects(s, on.source).length > 0;
  };
  const pick = (main: unknown, ideas: unknown, what: string): unknown => {
    if (!bad(main)) return main;
    const was = text(main);
    const { k, source } = about(was)!;
    const next =
      groundedChange(was, source) ||
      (Array.isArray(ideas) ? ideas : []).map(text).find((x) => x && about(x)?.k === k && !bad(x)) ||
      text(fixed[k]?.title) ||
      story(flows[k])?.title ||
      was;
    console.warn(`[insight] ${what}에 자료에 없는 결과`, was.slice(0, 60), guessedEffects(was, source).join('·'), '→', next.slice(0, 60));
    return next;
  };
  const keep = (ideas: unknown) => (Array.isArray(ideas) ? ideas.filter((x) => !bad(x)) : ideas);
  return {
    ...out,
    flows: fixed,
    headline: pick(out.headline, out.headlineIdeas, '큰 제목'),
    headlineIdeas: keep(out.headlineIdeas),
    push: pick(out.push, out.pushIdeas, '알림 제목'),
    pushIdeas: keep(out.pushIdeas),
  };
}

import { isNotPhoto } from './photo';
import { isCategory, type CategoryId } from '@maengo/core/categories';
import { tidyAmount } from '@maengo/core/amount';
import { pressName } from '@maengo/core/title';
import type { Tier } from '@maengo/core/types';

// 소식 내용을 조립하는 순수 함수. DB에서 읽는 건 lib/server/feed.ts가 하고, 여기는 받은 줄만 다룬다(테스트: lib/__tests__/cluster-info.test.ts).
// 소식 하나 = 묶음(cluster) 하나: 요약(summaries) + 토픽별 why(cluster_why) + 묶인 글(items). 대표 글(rep_item_id)이 출처·주소가 된다.

/** 모든 플랜이 기본(basic) 요약을 본다(Pro 요약은 만들지 않는다, 2026-10-14). 앞에 있을수록 먼저 고른다 */
export const TIERS: Tier[] = ['basic'];

/** 소식 내용(오늘·상세·듣기). 보관함 목록은 DB 함수 library_page가 따로 만든다 */
export interface ClusterInfo {
  title: string;
  short: string;
  category: CategoryId;
  author: string | null;
  publishedAt: string | null;
  kind: 'article' | 'video';
  url: string;
  sourceLabel: string;
  body: string[];
  scenes?: { t: string; label: string }[];
  /** '○○에서도 다뤘어요'(대표 글 말고 다른 출처가 있을 때) */
  coverage?: string;
  /** 원문 대표 사진(대표 글, 없으면 같은 소식의 다른 글). 영상·없으면 null */
  photo: { url: string; source: string } | null;
  /** 이 소식을 다룬 출처 수(대표 글 포함, 같은 출처는 한 번) */
  sourceCount: number;
  /** 토픽 id → why 문구 */
  why: Map<string, string>;
}

export interface SummaryRow {
  cluster_id: number;
  tier: Tier;
  title: string;
  short: string;
  body: string[];
  category: string;
  author: string | null;
  published_at: string | null;
  scenes: { t: string; label: string }[] | null;
}
export interface WhyRow {
  cluster_id: number;
  topic_id: string;
  tier: Tier;
  why: string;
}
export interface ItemRow {
  id: number;
  cluster_id: number;
  canonical_url: string;
  kind: 'article' | 'video';
  author: string | null;
  /** 원문 대표 이미지 주소(2026-11-10, 수집 때 RSS 또는 요약 때 og:image) */
  image_url?: string | null;
  sources: { name: string } | null;
}

/** 언론사 이름(지면 이름은 뗀다). '연합뉴스 경제'와 '연합뉴스 마켓'은 한 곳이다(2026-12-27, '언론 2곳'으로 세고 있었다) */
const pressOf = (m: Pick<ItemRow, 'sources'>): string => pressName(m.sources?.name ?? '');

/** 상세 화면 사진: 대표 글의 이미지, 없으면 같은 소식의 다른 글 이미지. 사진 출처는 그 글의 출처. 영상 소식은 썸네일을 따로 쓴다 */
function photoOf(rep: ItemRow, list: ItemRow[]): ClusterInfo['photo'] {
  if (rep.kind !== 'article') return null;
  // 링크 카드·로고는 사진이 아니라 건너뛴다(lib/photo.ts)
  const withImage = [rep, ...list.filter((m) => m !== rep && m.kind === 'article')].find((m) => m.image_url && !isNotPhoto(m.image_url));
  return withImage?.image_url ? { url: withImage.image_url, source: pressOf(withImage) } : null;
}
export interface RepRow {
  id: number;
  rep_item_id: number | null;
}

/** 네 표에서 따로 읽은 줄들 */
export interface ClusterParts {
  summaries: SummaryRow[];
  whys: WhyRow[];
  reps: RepRow[];
  items: ItemRow[];
}

const tierRank = (t: Tier) => TIERS.indexOf(t);

/** 대표 글. 대표가 지워졌으면(rep_item_id null·없음) 아무 글이나 */
const pickRep = <T extends { id: number }>(items: T[], repId: number | null | undefined): T | undefined => items.find((m) => m.id === repId) ?? items[0];

/** 다른 출처 이름들(대표 글 출처는 뺀다, 중복 없이) → 안내 문구 */
function coverageOf(others: string[]): string | undefined {
  if (others.length === 0) return undefined;
  return others.length === 1 ? `${others[0]}에서도 다뤘어요` : `${others[0]} 외 ${others.length - 1}곳에서도 다뤘어요`;
}

/** ids 순서와 상관없이 묶음 id → 소식 내용. 요약이나 글이 없는 묶음은 뺀다 */
export function assembleClusterInfo(ids: number[], parts: ClusterParts): Map<number, ClusterInfo> {
  const out = new Map<number, ClusterInfo>();
  const best = new Map<number, SummaryRow>();
  for (const s of parts.summaries) {
    const cur = best.get(s.cluster_id);
    if (!cur || tierRank(s.tier) < tierRank(cur.tier)) best.set(s.cluster_id, s);
  }
  const why = new Map<number, Map<string, { tier: Tier; text: string }>>();
  for (const w of parts.whys) {
    const m = why.get(w.cluster_id) ?? why.set(w.cluster_id, new Map()).get(w.cluster_id)!;
    const cur = m.get(w.topic_id);
    if (!cur || tierRank(w.tier) < tierRank(cur.tier)) m.set(w.topic_id, { tier: w.tier, text: w.why });
  }
  const repOf = new Map(parts.reps.map((c) => [c.id, c.rep_item_id]));
  const members = new Map<number, ItemRow[]>();
  for (const it of parts.items) (members.get(it.cluster_id) ?? members.set(it.cluster_id, []).get(it.cluster_id)!).push(it);
  for (const id of new Set(ids)) {
    const s = best.get(id);
    const list = members.get(id) ?? [];
    const rep = pickRep(list, repOf.get(id));
    if (!s || !rep) continue;
    const others = [...new Set(list.filter((m) => m !== rep).map(pressOf).filter((n) => n && n !== pressOf(rep)))];
    out.set(id, {
      // 새 요약은 저장할 때 맞춘다. 그 전에 저장한 제목('4만7000달러')은 여기서(core/util/amount.ts)
      title: tidyAmount(s.title),
      short: s.short,
      body: s.body,
      category: isCategory(s.category) ? s.category : 'etc',
      author: s.author ?? rep.author,
      publishedAt: s.published_at,
      scenes: s.scenes ?? undefined,
      kind: rep.kind,
      url: rep.canonical_url,
      sourceLabel: pressOf(rep),
      coverage: coverageOf(others),
      photo: photoOf(rep, list),
      sourceCount: new Set(list.map((m) => pressOf(m) || `#${m.id}`)).size,
      why: new Map([...(why.get(id) ?? new Map())].map(([t, v]) => [t, v.text])),
    });
  }
  return out;
}

/** 피드 줄(feeds)에 묶음을 같이 받았을 때(PostgREST embed)의 모양 */
export interface EmbeddedCluster {
  rep_item_id: number | null;
  summaries: SummaryRow[];
  cluster_why: WhyRow[];
  items: ItemRow[];
}

/** 같이 받은 묶음들을 네 표로 편다. 같은 묶음이 여러 줄(날짜)에 있으면 한 번만 */
export function partsOfEmbedded(rows: { cluster_id: number; clusters?: EmbeddedCluster | null }[]): ClusterParts {
  const parts: ClusterParts = { summaries: [], whys: [], reps: [], items: [] };
  const seen = new Set<number>();
  for (const r of rows) {
    if (!r.clusters || seen.has(r.cluster_id)) continue;
    seen.add(r.cluster_id);
    parts.reps.push({ id: r.cluster_id, rep_item_id: r.clusters.rep_item_id });
    parts.summaries.push(...r.clusters.summaries);
    parts.whys.push(...r.clusters.cluster_why);
    parts.items.push(...r.clusters.items);
  }
  return parts;
}

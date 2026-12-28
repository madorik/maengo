import type { CategoryId } from '../categories';
import type { Impact } from '../feed/impact';
import type { Persona, ScriptLine, Topic, Voice } from '../types';

export interface WhyInput {
  model: string;
  clusterId: number;
  title: string;
  short: string;
  body: string[];
  topicId: string;
  topicName: string;
  /** 'RAG에 관심 있다면' (whyLead) */
  lead: string;
}

export interface ScriptInput {
  model: string;
  title: string;
  short: string;
  /** 전체 글(문단 단위). 듣기는 이 본문을 읽는다 */
  body: string[];
}

export interface ClassifyInput {
  model: string;
  title: string;
  short: string;
  body: string[];
}

/** 내 관심 링크로 넣은 사이트의 성격. ok가 아니면 넣지 않는다 */
export const SITE_VERDICTS = ['ok', 'adult', 'gambling', 'illegal', 'scam'] as const;
export type SiteVerdict = (typeof SITE_VERDICTS)[number];

export interface ScreenSiteInput {
  model: string;
  /** 피드 이름 */
  name: string;
  /** 사이트 주소의 호스트 */
  host: string;
  /** 최근 글(제목·설명 앞부분), 최대 5개 */
  posts: { title: string; excerpt: string | null }[];
  /** 화면에서 기다리는 검사라 짧게 끊는다(기본 6초) */
  timeoutMs?: number;
}

export interface ScreenInterestInput {
  model: string;
  /** 사용자가 기타에 적은 말(1~3개) */
  phrases: string[];
  /** 화면에서 기다리는 검사라 짧게 끊는다(기본 6초) */
  timeoutMs?: number;
}

export interface MapTopicsInput {
  model: string;
  /** 유저가 적은 관심사 문장 */
  text: string;
  /** 고를 수 있는 토픽 사전. 여기 없는 id는 돌려주지 않는다 */
  dictionary: readonly Topic[];
}

export interface SpeakInput {
  model: string;
  persona: Persona;
  voice: Voice;
  lines: ScriptLine[];
  /** 목소리 말투 지시 뒤에 덧붙일 말(Gemini만, 기다림 안내처럼 따로 천천히 읽힐 때). 없으면 목소리 말투 그대로 */
  styleExtra?: string;
}

export interface SpeakOutput {
  /** 모노 PCM. sampleRate·bitsPerSample은 같은 에피소드 안에서 모두 같아야 이어 붙일 수 있다 */
  pcm: Uint8Array;
  sampleRate: number;
  bitsPerSample: 8 | 16;
  /** 각 줄이 시작·끝나는 시각(세그먼트 기준) */
  lineTimesMs: { startMs: number; endMs: number }[];
  durationMs: number;
}

/** 웹과 파이프라인이 부르는 AI 기능. 구현은 지금 더미 하나, 키가 들어오면 Gemini를 붙인다. */
export interface AiClient {
  readonly provider: 'dummy' | 'gemini';
  why(input: WhyInput): Promise<string>;
  /** 글 카테고리 하나. 클러스터마다 한 번만 부르고 캐시한다 */
  classify(input: ClassifyInput): Promise<CategoryId>;
  /** 관심사 문장 → 토픽 id(최대 3개). 맞는 게 없으면 빈 배열 */
  mapTopics(input: MapTopicsInput): Promise<string[]>;
  /** 기타에 적은 말 중 성인 콘텐츠 관련어가 있는지. 실패하면 던진다(부르는 쪽이 통과로 처리) */
  screenInterest(input: ScreenInterestInput): Promise<{ adult: boolean }>;
  /** 내 관심 링크로 넣은 사이트가 성인·도박·불법·사기 사이트인지. 실패하면 던진다(부르는 쪽이 통과로 처리) */
  screenSite(input: ScreenSiteInput): Promise<{ verdict: SiteVerdict }>;
  script(input: ScriptInput): Promise<ScriptLine[]>;
  speak(input: SpeakInput): Promise<SpeakOutput>;
}

// ---- 파이프라인(요약·임베딩). Gemini 구현만 있다 ----

export interface SummarizeSource {
  title: string;
  sourceName: string;
  url: string;
  author?: string | null;
  publishedAt?: string | null;
  /** 출처 신뢰도(feed/quality.ts의 credibilityLabel). 공식·큐레이션·전문 출처는 높음 */
  credibility?: '높음' | '보통';
  /** 유튜브 조회수, 해커 뉴스 점수(있을 때) */
  views?: number | null;
  hnPoints?: number | null;
  /** 본문(또는 본문을 못 읽었으면 RSS 설명). 호출하는 쪽이 길이를 자른다 */
  text: string;
}

export interface SummarizeInput {
  model: string;
  kind: 'article' | 'video';
  /** 같은 소식을 다룬 글들. 첫 번째가 대표 */
  sources: SummarizeSource[];
  /** 영상이면 유튜브 주소. 모델이 영상을 직접 본다 */
  videoUrl?: string;
  /** 고를 수 있는 토픽 사전 */
  dictionary: readonly Topic[];
}

export interface SummarizeOutput {
  /** 소식이 아니면(광고·채용·본문 없음) 이유를 담아 돌려준다. 나머지 칸은 비어 있을 수 있다 */
  skip: string | null;
  title: string;
  short: string;
  body: string[];
  category: CategoryId;
  /** 소식의 무게(feed/impact.ts). 랭킹이 큰 소식을 앞에 놓는다. 모르면 null */
  impact: Impact | null;
  author: string;
  topics: { topicId: string; relevance: number }[];
  /** 토픽별 "왜 중요한가" 본문(앞머리 제외) */
  why: { topicId: string; text: string }[];
  scenes?: { t: string; label: string }[];
}

export type UsageKind = 'summary' | 'why' | 'script' | 'tts' | 'embed' | 'video' | 'topic_map' | 'classify' | 'screen' | 'support' | 'ask' | 'report' | 'insight' | 'anchor' | 'anchor_judge';

export interface UsageEvent {
  model: string;
  kind: UsageKind;
  inputTokens: number;
  outputTokens: number;
  /** 생각 토큰. 출력 요금으로 청구된다 */
  thinkingTokens: number;
}

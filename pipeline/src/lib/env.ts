import { GEMINI_MODELS } from '@maengo/core/ai';
import { DEFAULT_SITE_ORIGIN, MAENGO_BASE_PATH } from '@maengo/core/site';
// 로컬은 apps/web/.env.local을, GitHub Actions는 저장소 시크릿을 읽는다(package.json의 --env-file-if-exists).

function required(name: string, ...alts: string[]): string {
  for (const key of [name, ...alts]) {
    const v = process.env[key]?.trim();
    if (v) return v;
  }
  throw new Error(`환경 변수 ${name}이(가) 없어요`);
}

const num = (name: string, fallback: number) => {
  const raw = process.env[name]?.trim();
  const v = Number(raw);
  return raw && Number.isFinite(v) && v >= 0 ? v : fallback;
};

export const env = {
  supabaseUrl: required('NEXT_PUBLIC_SUPABASE_URL'),
  serviceRoleKey: required('SUPABASE_SERVICE_ROLE_KEY'),
  geminiKey: required('GEMINI_API_KEY'),
  /** 503이 계속될 때 대신 쓸 모델(고정 버전, core/ai/models.ts) */
  geminiFallback: GEMINI_MODELS.fallback,
  /** 한 번 실행에서 요약할 클러스터 수 상한(무료 등급 하루 요청 한도를 지키려고) */
  summarizeLimit: num('PIPELINE_SUMMARIZE_LIMIT', 40),
  /** 하루(KST) Gemini 추정 지출 상한(달러). 넘으면 그날 요약·임베딩을 멈춘다(lib/ai-guard.ts) */
  geminiDailyCapUsd: num('GEMINI_DAILY_USD_CAP', 1),
  /** 한 번 실행에서 요약할 영상 수 상한. 영상은 요약하지 않는다(2026-10-23 사용자 결정, 유튜브 출처도 뺐다) */
  videoLimit: num('PIPELINE_VIDEO_LIMIT', 0),
  maxVideoMinutes: num('PIPELINE_MAX_VIDEO_MINUTES', 20),
  /** OpenAI 키(주간 리포트 정리, 2026-12-02 처리방침 시행부터). 없거나 AI_PROVIDER=gemini면 Gemini로 만든다 */
  openaiKey: process.env.AI_PROVIDER?.trim() === 'gemini' ? '' : (process.env.OPENAI_API_KEY?.trim() ?? ''),
  /** 한국은행 ECOS Open API 키(이번 주 리포트 '지난주 시장', lib/markets.ts). 없으면 지표 칸 없이 만든다. 리포트는 Vercel에서 돌아 Vercel 환경 변수에도 있어야 한다 */
  ecosKey: process.env.ECOS_API_KEY?.trim() ?? '',
  /** 세인트루이스 연준 FRED 키(이번 주 리포트 일정 후보의 미국 지표 발표일, 2026-11-29). 없으면 발표 일정 없이 브리핑·소식에 나온 날짜로만 */
  fredKey: process.env.FRED_API_KEY?.trim() ?? '',
  /** 금융감독원 OpenDART 키(큰 기업 실적 발표 예고·잠정실적, 2026-12-26, lib/dart.ts). 없으면 실적 일정·결과는 기사로만 */
  dartKey: process.env.DART_API_KEY?.trim() ?? '',
  /** 공공데이터포털(금융위원회 지수시세정보). 없으면 '결과에 따라'의 업종 위치·반도체 기록 없이 만든다(2026-12-27) */
  dataGoKey: process.env.DATA_GO_KR_API_KEY?.trim() ?? '',
  /** 알림을 눌렀을 때 열 맹고 주소(웹 푸시 링크). 도메인 + /maengo, 끝에 / 없음 */
  siteUrl: new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || DEFAULT_SITE_ORIGIN).origin + MAENGO_BASE_PATH,
};

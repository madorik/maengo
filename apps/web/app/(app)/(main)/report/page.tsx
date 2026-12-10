import { addDays, kstDate, kstDayLabel } from "@maengo/core/kst";
import { aheadPreview } from "@maengo/core/outlook";
import { reportPreview, reportTitle, weekStart, type ReportPeriod } from "@maengo/core/report";
import { REPORT_OPENAI_FROM } from "@maengo/core/site";
import type { Metadata } from "next";
import Link from "next/link";
import { IconBack, IconChevronRight, IconTrendUp } from "@/components/icons";
import { AheadReportFree, AheadReportPremium } from "@/components/report/ahead/AheadReport";
import { ReportBody } from "@/components/report/ReportBody";
import { ReportFree } from "@/components/report/ReportFree";
import { MakeReport, ReportSeen, ReportVisit } from "@/components/report/ReportClient";
import { ADD_MINE_STEPS, MAKE_STEPS, MINE_STEP } from "@/lib/report-steps";
import { slashDate } from "@/lib/report-view";
import { ReportTeaser } from "@/components/report/ReportTeaser";
import { WeekStrip } from "@/components/report/WeekStrip";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { entitlements } from "@/lib/server/profile";
import { quizViews } from "@/lib/server/quiz";
import { eventFollowState } from "@/lib/server/result-follows";
import { reportHead } from "@/lib/server/report-head";
import { insightMarkets } from "@/lib/server/markets";
import { makeableStart, reportList, reportOf } from "@/lib/server/report";
import { usReleaseDates } from "@/lib/server/us-releases";
import { hadSubscription } from "@/lib/server/billing";
import { requireProfile } from "@/lib/server/session";

export const metadata: Metadata = { title: "이번 주 리포트" };

/** 바깥 서버(ECOS·FRED)를 리포트가 기다리는 최대 시간 */
const EXTERNAL_WAIT_MS = 1500;
/** ms 안에 오지 않거나 실패하면 fallback(받기는 뒤에서 이어져 다음에 열 때 캐시에 있다) */
function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((r) => (timer = setTimeout(() => r(fallback), ms)));
  return Promise.race([p.catch(() => fallback), late]).finally(() => clearTimeout(timer));
}

/**
 * 이번 주 리포트(2026-11-29 사용자: '지난 거 봐서 뭐해? 이번 주에 어떤 이슈들이 있을지 미리 알려 주는 거', 이름 '이번 주 리포트'. 그 전엔 '주간 리포트'로 지난주를 정리했다).
 * 이번 주 리포트는 Premium이 전부, Free는 이번 주 한 줄과 일정 전부, '결과에 따라'는 첫 일정 앞부분만(2026-12-01). 2026-12-04부터 남색 한 줄 + 탭 넷, 2026-12-10부터 이번 주 한 줄과 한 주 줄기 + 날짜별 페이지(components/report/ahead/AheadReport.tsx).
 * 예전 지난주 리포트는 그 모양 그대로 다시 볼 수 있다(ReportBody·ReportFree).
 * 2026-11-10 주간 리포트(월간은 뺐다). ?d=그 주 월요일(없으면 가장 최근 리포트). 예전 알림 주소의 ?p=는 무시한다.
 * 리포트는 아침 작업(08:00 KST)이 만들어 두고, 다 끝난 지난 기간 리포트가 아직 없으면 '지금 만들기'로 바로 만든다.
 * Premium은 전체(ReportBody), Free는 총평·숫자와 맛보기까지(ReportFree, 2026-11-19 사용자: Free에게도 보내고 더 보기는 Premium으로).
 * Free는 서버에서 추린 요약(reportPreview)만 받는다. 아직 리포트가 없는 Free에게는 예시와 Premium 안내(ReportTeaser). 규칙은 맹고-문서/리포트.md
 * 2026-11-25 화면 개편(6안 리포트 모양만 먼저 적용, 사용자): 큰 제목 '주간 리포트' + Premium 알약 + 한 줄 설명, 총평은 연한 주황 상자(2026-11-26 사용자: 연노랑 다 제거 → 남색 상자),
 * 관심사·경제·나의 한 주는 회색 둥근 면. 주 고르기는 이전·다음 화살표를 알약 하나로 묶었다.
 * 2026-11-26 개편(사용자: 핵심 내용을 우선순위로 세워 읽기 쉽게, 승인한 새 구성): 머리는 제목·Premium 알약과 오른쪽 주 고르기('‹ 11월 셋째 주 ›'), 아래 날짜 범위 한 줄.
 * 본문 순서는 ReportBody 머리 주석. 리포트가 없을 때만 한 줄 설명을 둔다(리포트가 있으면 첫 상자가 그 역할).
 */
export default async function ReportPage({ searchParams }: { searchParams: Promise<{ d?: string; e?: string }> }) {
  const [profile, sp] = await Promise.all([requireProfile(), searchParams]);
  const premium = entitlements(profile).reports;
  const period: ReportPeriod = "week";

  return (
    <div className="mx-auto max-w-[640px] px-5 pb-6 pt-3.5 lg:pb-10 lg:pt-10">
      {/* 핫부스터(2026-12-01): Free가 리포트에 들어오면 띄운다(lib/server/booster.ts). 아래 메뉴가 이 화면을 미리 받아 두므로(2026-12-09)
          그릴 때가 아니라 화면에 뜬 뒤 센다(ReportVisit → app/actions.ts noteReportVisit) */}
      {!premium && <ReportVisit />}
      <WeeklyReport period={period} wanted={sp.d} premium={premium} openEvent={eventParam(sp.e)} />
    </div>
  );
}

/** ?e=일정 차례(0부터). 숫자가 아니면 없음 */
const eventParam = (e?: string) => (e && /^\d{1,2}$/.test(e) ? Number(e) : undefined);

/** openEvent: 오늘 화면 '이번 주 일정' 줄을 눌러 오면 그 일정을 일정 분석 탭에서 연다(2026-12-09) */
async function WeeklyReport({ period, wanted, premium, openEvent }: { period: ReportPeriod; wanted?: string; premium: boolean; openEvent?: number }) {
  const profile = await requireProfile();
  const today = kstDate();
  const list = await reportList(profile, period);
  const ready = list.filter((r) => r.status === "ready");
  const makeable = makeableStart(period, today);
  // 고른 주(?d=)가 없으면 이번 주 리포트만 보인다. 예전엔 가장 최근 리포트를 보여 줘서, 이번 주 것이 아직 없을 때
  // 예전 형식 '지난주 리포트'(11월 16일~22일)가 '이번 주 리포트' 제목 아래 나왔다(2026-11-29 사용자 '날짜가 11월 16일부터 22일 일요일까지 써 있어 문제 있다')
  const picked = wanted ? ready.findIndex((r) => r.start === wanted) : -1;
  const at = picked >= 0 ? picked : ready.findIndex((r) => r.start === makeable);
  const current = at >= 0 ? ready[at] : undefined;
  const report = current ? await reportOf(profile, period, current.start) : null;
  // 아래 넷은 서로 기다리지 않게 한 번에 받는다(2026-12-04 '리포트 뜨는 속도가 너무 느려': 차례로 받았다).
  // 결과 알림(2026-12-01): Premium의 이번 주 일정마다 받는지(lib/server/result-follows.ts)
  // 결과 맞히기 O/X(2026-12-02): Free·Premium 같이, 일정마다 질문과 고른 것
  // 탭 '수치로 보면'·'이번 주'(2026-12-04): 지난주 마감 → 지금(ECOS)과 다음 주 미국 지표 발표일(FRED). 둘 다 바깥 서버라 늦으면 리포트를 붙잡아서
  // 공유 캐시(lib/server/markets·us-releases)에 담고, 그래도 1.5초 안에 안 오면 그 칸 없이 먼저 보인다
  const ahead = report?.kind === "ahead" ? report : null;
  // Free 탭 끝 버튼 아래 '처음 구독하면 무료 체험'은 구독한 적 없는 사람만(결제 페이지와 같은 판단, 2026-12-05)
  const [follows, quizzes, markets, releases, hadSub, head] = ahead
    ? await Promise.all([
        premium ? eventFollowState(profile.id, ahead.start, ahead.outlook) : ({} as Awaited<ReturnType<typeof eventFollowState>>),
        quizViews(profile.id, ahead.start, ahead.outlook),
        within(insightMarkets(["kospi", "usdkrw", "ktb3y", "base"], today), EXTERNAL_WAIT_MS, []),
        within(usReleaseDates(today), EXTERNAL_WAIT_MS, []),
        premium ? true : hadSubscription(profile.id).catch(() => true),
        // 맨 위 제목 뒤에 깔 기사 사진(제목에 맞는 그 주 소식 사진, 2026-12-10). 못 받으면 사진 없이
        reportHead(ahead.outlook).catch(() => null),
      ])
    : [{}, {}, [], [], true, null];
  // 이번 주 리포트가 아직 없으면(아침 작업 전이거나 그 뒤에 가입, 지난 7일에 앱을 안 연 Free) 지금 만들 수 있다
  const canMake = !list.some((r) => r.start === makeable);
  // 이번 주 것이 없을 때 지난 리포트로 가는 길(가장 최근 것)
  const latestPast = report ? undefined : ready.find((r) => r.start < makeable);
  // Free 때 받은 이번 주 리포트를 Premium이 되어 열면 '관심사별로 보면'을 더할 수 있다(맞춤 정보를 OpenAI로 보내서 처리방침 시행일부터)
  const canAddMine = premium && today >= REPORT_OPENAI_FROM && report?.kind === "ahead" && report.start === makeable && report.data.personal === undefined;
  const older = at >= 0 ? ready[at + 1] : undefined;
  const newer = at > 0 ? ready[at - 1] : undefined;
  const href = (start: string) => `/report?d=${start}`;

  return (
    <>
      {/* 머리: 제목 + Premium 알약, 오른쪽에 주 고르기(좁은 화면에서는 줄이 바뀐다) */}
      {/* 2026-11-29 사용자 '주간 선택하는 건 이번 주 리포트 오른쪽 끝으로': 한 줄에 들어가게 주 이름을 짧게('11월 5주') */}
      <header className="flex min-h-11 items-center gap-2">
        {/* 2026-11-29 사용자 '왕관 아이콘은 이번 주 리포트 문자 앞으로': Premium 기능 표시(왕관, PremiumBadge)를 제목 앞에. 'Premium' 글자 알약은 뺐다(같은 뜻이고 한 줄에 안 들어간다) */}
        <h1 className="flex shrink-0 items-center gap-1.5 text-[24px] font-extrabold tracking-[-0.05em]">
          <PremiumBadge className="[&_svg]:size-[22px]" />
          이번 주 리포트
        </h1>
        {report && (
          <div className="ml-auto flex shrink-0 items-center rounded-full border border-line-dark">
            <Step to={older && href(older.start)} label="이전 리포트" dir="prev" />
            <span className="px-0.5 text-center text-[13.5px] font-bold tabular-nums">
              {/* 기간('12/7 – 12/13', 2026-12-10 날짜별 리포트 시안. 예전 '12월 2주') */}
              <span aria-hidden="true">{weekRange(report.start)}</span>
              <span className="sr-only">{reportTitle(period, report.start, today)}</span>
            </span>
            <Step to={newer && href(newer.start)} label="다음 리포트" dir="next" />
          </div>
        )}
      </header>
      {report ? (
        // 이번 주 리포트는 '이번 주 한 줄' 아래 한 주 줄기가 있다(AheadReport). 예전 지난주 리포트만 위에 한 주 달력
        report.kind === "past" && (
          <>
            <WeekStrip start={report.start} today={today} />
            {/* 2026-11-29 전 리포트는 지난주를 정리한 예전 형식이라 그렇게 적는다 */}
            <p className="mt-2 text-[13px] font-semibold text-sub">예전 형식(지난주 정리) 리포트예요</p>
          </>
        )
      ) : (
        <p className="mt-1 text-[14px] font-medium leading-relaxed text-sub">이번 주에 나올 경제 일정과 결과에 따라 달라지는 것을 월요일 아침에 미리 정리해요</p>
      )}

      {canMake && (
        // 처음 온 회원의 기능 안내 4단계가 짚는 곳(리포트가 아직 없으면 이 칸, 있으면 '이번 주 한 줄', components/today/FeatureTour.tsx)
        <section aria-labelledby="report-make" data-tour="report-week" className="mt-5 border-y border-line py-5">
          <p className="text-[13px] font-extrabold text-mango-deep">이번 주 리포트</p>
          <h2 id="report-make" className="mt-1.5 text-[19px] font-extrabold leading-snug tracking-[-0.04em]">
            이번 주 리포트를 지금 만들 수 있어요
          </h2>
          <p className="mt-1.5 text-[15px] font-medium leading-[1.55] text-ink/80">이번 주에 나올 경제 일정을 한 장으로 미리 정리해요</p>
          <div className="mt-4">
            {/* 누르면 만드는 재료를 한 줄씩 짚는다. Premium은 처리방침 시행일부터 '관심사별로 보면'까지 만든다 */}
            <MakeReport period={period} label="이번 주 리포트 만들기" steps={premium && today >= REPORT_OPENAI_FROM ? [...MAKE_STEPS, MINE_STEP] : MAKE_STEPS} />
          </div>
          {latestPast && (
            <Link href={href(latestPast.start)} className="mt-3 flex min-h-11 items-center justify-center gap-1 text-[14px] font-bold text-sub no-underline hover:underline">
              {`지난 리포트 보기 · ${reportTitle(period, latestPast.start, today)}`}
              <IconChevronRight className="size-4" />
            </Link>
          )}
        </section>
      )}

      {canAddMine && (
        <section aria-labelledby="report-mine" className="mt-5 border-y border-line py-5">
          <h2 id="report-mine" className="text-[19px] font-extrabold leading-snug tracking-[-0.04em]">
            관심사별로 보면을 더할 수 있어요
          </h2>
          <p className="mt-1.5 text-[15px] font-medium leading-[1.55] text-ink/80">이번 주 일정이 알려 주신 사정과 관심 분야에 어떻게 닿는지 짚어 드려요</p>
          <div className="mt-4">
            <MakeReport period={period} label="관심사별로 보기" steps={ADD_MINE_STEPS} />
          </div>
        </section>
      )}

      {report ? (
        <>
          <ReportSeen period={period} start={report.start} />
          <div className={report.kind === "ahead" ? "" : "mt-[18px]"}>
            {/* 이번 주 리포트: 이번 주 한 줄과 한 주 줄기 + 날짜별 페이지(좌우로 넘김, 일정마다 핵심·결과에 따라·수치로 보면·관련 소식, 2026-12-10). Free는 서버가 추린 것만(aheadPreview) */}
            {report.kind === "ahead" ? (
              premium ? (
                <AheadReportPremium head={head} start={report.start} today={today} openEvent={report.start === wanted ? openEvent : undefined} data={report.data} outlook={report.outlook} follows={follows} quizzes={quizzes} markets={markets} releases={releases} />
              ) : (
                <AheadReportFree head={head} start={report.start} today={today} openEvent={report.start === wanted ? openEvent : undefined} preview={aheadPreview(report.outlook)} quizzes={quizzes} markets={markets} releases={releases} firstSub={!hadSub} />
              )
            ) : premium ? (
              <ReportBody period={period} start={report.start} data={report.data} />
            ) : (
              <ReportFree period={period} preview={reportPreview(report.data)} />
            )}
          </div>
        </>
      ) : (
        !canMake && (
          <>
            <div data-tour="report-week" className="mt-6 flex items-center gap-3.5 border-y border-line py-5">
              <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-mango text-[#17181C]">
                <IconTrendUp className="size-5" />
              </span>
              <p className="min-w-0 flex-1 text-[16px] font-bold leading-relaxed tracking-[-0.02em]">{emptyMessage(list[0]?.status === "empty", today)}</p>
            </div>
            {/* Free에게는 어떤 리포트가 오는지 예시와 Premium 안내도 */}
            {!premium && (
              <div className="mt-8">
                <ReportTeaser />
              </div>
            )}
          </>
        )
      )}
    </>
  );
}

/** 리포트가 하나도 없을 때. 예전 지난주 리포트를 받은 소식이 적어 비웠으면 그렇게, 아니면 다음 리포트가 나오는 날(다음 월요일) */
function emptyMessage(lastEmpty: boolean, today: string): string {
  if (lastEmpty) return "지난주엔 받은 소식이 적어 리포트를 만들지 않았어요.";
  return `다음 이번 주 리포트는 ${kstDayLabel(addDays(weekStart(today), 7))} 아침에 나와요.`;
}

/** 주 고르기 알약의 짧은 주 이름: '11월 5주'(그 주 월요일이 그 달 몇 번째 월요일인지, 화면 읽기에는 reportTitle '11월 다섯째 주') */
function weekRange(start: string): string {
  return `${slashDate(start)} – ${slashDate(addDays(start, 6))}`;
}

/** 이전·다음 주 화살표(알약 안 32px 둥근 버튼, 눌리는 자리는 ::before로 넓혔다). 갈 곳이 없으면 흐리게 */
function Step({ to, label, dir }: { to: string | undefined; label: string; dir: "prev" | "next" }) {
  const icon = dir === "prev" ? <IconBack className="size-4" /> : <IconChevronRight className="size-4" />;
  const box = "relative inline-flex size-8 shrink-0 items-center justify-center rounded-full no-underline";
  return to ? (
    <Link href={to} aria-label={label} className={`${box} before:absolute before:-inset-1 before:content-[''] hover:bg-snow`}>
      {icon}
    </Link>
  ) : (
    <span aria-hidden="true" className={`${box} text-faint opacity-50`}>
      {icon}
    </span>
  );
}

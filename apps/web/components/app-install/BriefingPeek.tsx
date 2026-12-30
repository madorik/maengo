import type { ReactNode } from "react";
import { IconArchive, IconBars, IconBell, IconCalendar, IconHome, IconPlay } from "@/components/icons";
import { AnchorFace } from "@/components/listen/AnchorFace";
import { ISSUE_ROW, IssueRowBody } from "@/components/today/issue/IssueRowBody";
import { BulbMark } from "@/components/today/issue/parts";
import { MarketOvernight, MarketPoints, MarketToday } from "@/components/today/MarketPreview";
import { DayMark } from "@/components/today/TodayAgenda";
import { Phrases } from "@/components/ui/Phrases";
import type { BriefingPeek as Peek } from "@/lib/briefing-peek";
import { briefingName } from "@/lib/briefing-when";
import { keepNumbers } from "@/lib/insight-card";
import { opsParts } from "@/lib/market-preview";
import { kstDate } from "@maengo/core/kst";
import { briefingOps } from "@maengo/core/market-days";
import { slotName } from "@maengo/core/sections";

/**
 * 앱 받기 화면의 휴대폰(2026-12-30 시안 3안 '앱 화면 먼저'). 찍어 둔 그림이 아니라 그날 출근길 브리핑을 오늘 화면과 같은 부품으로 그린다(날마다 바뀐다).
 * 사용자 '상승 하락률이랑 밤사이 미국 증시 오늘 움직일 포인트 이런것도 보여지게해야해. 중요해':
 * - 넓은 화면은 휴대폰 두 대. 왼쪽은 큰 제목·일정·국내 증시 예상(상승·하락 비율)·밤사이 미국 증시, 오른쪽은 오늘 움직일 포인트·이슈 분석·앵커 듣기
 * - 휴대폰으로 열면 한 대에 세 칸이 이어진다(내려 보면 다 나온다)
 * 글자 크기는 앱과 같은 390px 화면 그대로 두고 통째로 줄인다(globals.css .peek의 zoom). 보기만 하는 그림이라 누를 수 없고, 화면 낭독기에는 한 문장으로 읽힌다.
 * 기사 사진은 쓰지 않는다(언론사 사진이라 앱 밖 홍보 화면에 옮기지 않는다): 사진 머리 대신 남색 머리
 */
export function BriefingPeek({ peek }: { peek: Peek }) {
  const { date, headline, fact, preview, odds, overnight, issues } = peek;
  const today = date === kstDate();
  const name = briefingName(date, "am");
  const ops = briefingOps(date, "am")[0];
  const op = ops ? opsParts(ops) : null;
  // 듣기 카드에 반쯤 가리지 않게 포인트가 많은 날은 이슈를 하나만
  const more = issues.slice(0, (preview.points?.length ?? 0) > 2 ? 1 : 2);
  return (
    <div className="peek flex justify-center gap-[30px]">
      <Phone label={`맹고 앱 화면: ${name} 브리핑. ${headline}. 코스피가 오를 비율 ${odds.up}%, 내릴 비율 ${odds.down}%, ${overnight.title} 숫자와 오늘 움직일 포인트`}>
        <div className="bg-[#1F2340] px-5 pb-[22px] pt-6 text-white">
          <div className="flex min-h-[26px] items-center justify-between gap-3">
            <p className="text-[19px] font-black tracking-[-0.04em]">{name}</p>
            {today && <p className="text-[14.5px] font-extrabold tracking-[-0.02em] text-mango">새로 도착</p>}
          </div>
          <p className="mt-2.5 break-keep text-[30px] font-black leading-[1.4] tracking-[-0.045em] text-balance">
            <span className="photo-mark">
              <Phrases text={headline} />
            </span>
          </p>
          {/* 휴대폰에서는 주소창이 있어도 첫 화면에 상승·하락 비율이 들어오게 근거 줄과 일정 줄을 뺀다 */}
          {fact && (
            <p className="mt-5 hidden items-start gap-2.5 break-keep text-[15.5px] font-semibold leading-[1.55] tabular-nums lg:flex">
              <BulbMark className="mt-0.5 size-5" />
              <span className="min-w-0 flex-1">{keepNumbers(fact)}</span>
            </p>
          )}
        </div>
        {op && (
          <div className="hidden items-start gap-3.5 border-b border-line px-5 py-3.5 lg:flex">
            <DayMark date={date} />
            <p className="min-w-0 flex-1">
              <span className="block break-keep text-[16.5px] font-extrabold leading-[1.4] tracking-[-0.035em]">{op.title}</span>
              {op.note && <span className="mt-px block break-keep text-[14px] font-semibold leading-[1.5] tracking-[-0.02em] text-sub">{op.note}</span>}
            </p>
          </div>
        )}
        <div className="px-4 pb-7">
          <MarketToday preview={preview} odds={odds} />
          <MarketOvernight overnight={overnight} />
          <div className="lg:hidden">
            <MarketPoints preview={preview} />
          </div>
        </div>
      </Phone>
      <Phone className="hidden lg:flex" label={`맹고 앱 화면: 오늘 움직일 포인트, 이슈 분석, ${slotName("am", date)} 브리핑을 읽어 주는 AI 앵커`}>
        <div className="relative min-h-0 flex-1">
          {/* 키는 왼쪽 휴대폰에 맞춘다. 글이 길어 넘치면 앱에서 내려 읽는 것처럼 듣기 카드 뒤로 들어간다 */}
          <div className="absolute inset-0 overflow-hidden px-4">
            <MarketPoints preview={preview} />
            <section className="mt-6 px-1.5">
              <h2 className="pb-2 text-[19px] font-black tracking-[-0.035em]">오늘의 이슈 분석</h2>
              <ul className="divide-y divide-line border-t border-line">
                {more.map((f) => (
                  <li key={f.title} className={ISSUE_ROW}>
                    <IssueRowBody flow={{ text: "", ids: [], ...f }} today={date} />
                  </li>
                ))}
              </ul>
            </section>
          </div>
          <div className="tile absolute inset-x-3 bottom-3 flex flex-col gap-3.5 rounded-[28px] px-4 pb-3.5 pt-4 shadow-[0_14px_36px_rgb(31_35_64/0.2)]">
            <div className="flex items-center gap-3">
              <AnchorFace voice="f" className="size-[52px] shadow-[0_0_0_2.5px_var(--color-paper),0_0_0_4.5px_var(--color-mango)]" />
              <p className="min-w-0 flex-1 break-keep text-[17px] font-extrabold leading-[1.38] tracking-[-0.03em]">
                {slotName("am", date)} 브리핑,
                <br />
                앵커가 읽어 드릴까요?
              </p>
            </div>
            <div className="flex gap-2">
              <span className="flex h-[50px] shrink-0 items-center rounded-full bg-snow px-5 text-[15px] font-bold">괜찮아요</span>
              <span className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-full bg-mango px-4 text-[16px] font-extrabold text-[#1F2340]">
                <IconPlay className="size-[18px]" />
                네, 들을게요
              </span>
            </div>
          </div>
        </div>
      </Phone>
    </div>
  );
}

const TABS = [
  { label: "브리핑", Icon: IconHome },
  { label: "증시", Icon: IconBars },
  { label: "일정", Icon: IconCalendar },
  { label: "보관함", Icon: IconArchive },
];

/** 휴대폰 테두리와 앱 머리말(TopBar)·아래 메뉴(BottomNav). 안쪽 폭은 앱과 같은 390px */
function Phone({ label, className = "flex", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="img" aria-label={label} className={`w-[412px] shrink-0 flex-col overflow-hidden rounded-[58px] border-[11px] border-[#1F2340] bg-paper text-ink dark:border-line-dark ${className}`}>
      <div aria-hidden="true" inert className="flex min-h-0 flex-1 flex-col text-left">
        <div className="flex min-h-14 shrink-0 items-center gap-2.5 border-b border-line pl-6 pr-5 pt-1.5">
          <span className="text-[21px] font-bold tracking-[-0.035em]">맹고</span>
          <span className="h-3.5 w-px bg-line-dark" />
          <span className="text-[15px] font-medium tracking-[-0.02em] text-sub">경제 뉴스 브리핑</span>
          <IconBell className="ml-auto size-6" />
        </div>
        {children}
        <div className="relative z-10 grid shrink-0 grid-cols-4 rounded-t-[24px] border-t border-line bg-paper px-3 pb-3.5 pt-2 shadow-[0_-6px_24px_rgb(31_35_64/0.06)]">
          {TABS.map(({ label: tab, Icon }, k) => (
            <span key={tab} className={`flex min-h-[52px] flex-col items-center justify-center gap-1 text-[12px] tracking-[-0.01em] ${k ? "font-semibold text-sub" : "font-extrabold"}`}>
              <span className={`flex h-[30px] w-14 items-center justify-center rounded-full ${k ? "" : "bg-mango text-[#1F2340]"}`}>
                <Icon className="size-[22px]" />
              </span>
              {tab}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

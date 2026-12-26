/** @jsxRuntime automatic */
// 관리자 기능 탭 보기(2026-12-03 개편, 시안 '기능'). 숫자는 admin_features(껍데기 FeaturesTab.tsx).
// 기간에 활동한 회원 중 기능마다 쓴 사람, 아무도 안 쓴 기능, 출퇴근 알림(보냄 → 눌러서 들어옴), 알림 받는 기기와 앱 버전.

import type { AdminRange } from "../../lib/admin-range";
import { type AdminFeatures, dayKo, featureRows, num, periodLabels } from "../../lib/admin-stats";
import { Block, Foot, RowBar } from "./view-parts";

const SLOT = { am: "출근길 7:10", pm: "퇴근길 17:10" } as const;

/** 쓴 사람 비율 막대(0~1). 모르면(null) 빈 막대 */
function Gauge({ share, className = "" }: { share: number | null; className?: string }) {
  return (
    <div className={`h-2.5 rounded-full bg-line ${className}`}>
      {share !== null && share > 0 && <div className="h-2.5 rounded-full bg-ink" style={{ width: `${Math.max(1, Math.min(1, share) * 100)}%` }} />}
    </div>
  );
}

export function FeaturesView({ data, range, today }: { data: AdminFeatures; range: AdminRange; today: string }) {
  const label = periodLabels(range, today);
  const { used, unused, unknown } = featureRows(data);
  // 알림을 눌러 들어온 것은 push_opens를 쌓기 시작한 날부터(2026-12-03 개편 배포). 기간이 그 전에 걸치면 그날부터 센 값
  const since = data.pushOpensSince;
  const openNote = since === null ? "이번 개편 배포한 날부터 쌓여요" : since > range.from ? `${dayKo(since)}부터 셈` : null;
  const devMax = Math.max(1, ...data.devices.map((d) => d.n));
  const devTotal = data.devices.reduce((n, d) => n + d.n, 0);

  return (
    <>
      <Block
        id="use-title"
        title={`${label.days === 1 ? label.cur : `${label.cur} 동안`} 활동한 회원 ${num(data.active)}명이 쓴 기능`}
        desc={`막대는 ${num(data.active)}명 중 쓴 사람. 많이 쓰는 기능부터`}
        first
      >
        {/* 휴대폰은 표를 좌우로 밀지 않게 한 기능을 세 줄로 쌓는다(이름·사람 수 / 막대 / 설명·횟수·세기 시작, 2026-12-03 사용자 '게이지 때문에 좌우 스크롤'). PC는 네 칸 표 */}
        <div>
          <div className="hidden grid-cols-[minmax(150px,1.1fr)_minmax(0,2fr)_80px_96px] gap-3.5 border-b border-line pb-2 text-[12.5px] font-bold text-sub md:grid">
            <span>기능</span>
            <span>쓴 사람</span>
            <span className="text-right">횟수</span>
            <span className="text-right">세기 시작</span>
          </div>
          {used.length === 0 && <p className="border-b border-line py-6 text-[14px] font-semibold text-sub">이 기간에 쓴 기능이 없어요</p>}
          {used.map((f) => (
            <div key={f.key} className="border-b border-line py-3">
              <div className="md:hidden">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 text-[15px] font-extrabold">{f.name}</p>
                  <span className="shrink-0 text-[17px] font-extrabold">{num(f.users ?? 0)}명</span>
                </div>
                <Gauge share={f.share} className="mt-2" />
                <p className="mt-1.5 text-[12px] font-semibold text-sub">{[f.note, f.count, f.since === "—" ? "" : `${f.since}부터`].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="hidden grid-cols-[minmax(150px,1.1fr)_minmax(0,2fr)_80px_96px] items-center gap-3.5 md:grid">
                <div className="min-w-0">
                  <p className="text-[15px] font-extrabold">{f.name}</p>
                  <p className="mt-0.5 text-[12px] font-semibold text-sub">{f.note}</p>
                </div>
                <div className="flex min-w-0 items-center gap-3">
                  <Gauge share={f.share} className="flex-1" />
                  <span className="w-16 shrink-0 text-right text-[17px] font-extrabold">{num(f.users ?? 0)}명</span>
                </div>
                <p className="text-right text-[15px] font-bold tabular-nums">{f.count}</p>
                <p className="text-right text-[12.5px] font-semibold text-sub">{f.since}</p>
              </div>
            </div>
          ))}
        </div>

        {unused.length > 0 && (
          <>
            <h3 className="mt-3 text-[15px] font-extrabold">{label.days === 1 ? label.cur : `${label.cur} 동안`} 아무도 안 쓴 기능</h3>
            <div className="flex flex-wrap gap-x-10">
              {unused.map((f) => (
                <p key={f.key} className="min-w-[220px] border-b border-line py-2.5 text-[14px] font-bold">
                  {f.name}
                  <span className="ml-2 text-[12.5px] font-semibold text-sub">{f.since === "—" ? "" : `${f.since}부터`}</span>
                </p>
              ))}
            </div>
          </>
        )}

        {unknown.length > 0 && (
          <Foot>
            셀 수 없는 기능: {unknown.map((f) => f.name).join(", ")}. 이 기간 기록이 지워졌어요(2026년 12월 개편부터는 날마다 숫자를 따로 남겨요).
          </Foot>
        )}
      </Block>

      <Block id="push-title" title="출퇴근 알림" desc={`사람마다 하루 한 번씩 센 합이에요(한 사람이 ${label.days === 1 ? "받으면 1번" : `${label.days}일 받으면 ${label.days}번`})`}>
        <div className="grid gap-x-12 gap-y-6 md:grid-cols-2">
          {data.push.map((p) => {
            const miss = [
              p.muted ? `알림 꺼짐 ${num(p.muted)}번` : "",
              p.had ? `이미 받음 ${num(p.had)}번` : "",
              p.failed ? `실패 ${num(p.failed)}번` : "",
              p.noDevice ? `기기 없음 ${num(p.noDevice)}번` : "",
            ].filter(Boolean);
            return (
              <div key={p.slot} className="flex flex-col gap-3 pt-1">
                <p className="text-[15px] font-extrabold">{SLOT[p.slot]}</p>
                <div className="flex flex-wrap gap-8">
                  <div>
                    <p className="text-[13px] font-bold text-sub">보냄</p>
                    <p className="mt-1 text-[30px] font-extrabold leading-tight tracking-[-0.03em]">{num(p.sent)}번</p>
                    <p className="mt-0.5 text-[12.5px] font-semibold text-sub">
                      {label.prev} {num(p.prevSent)}번
                    </p>
                  </div>
                  <div>
                    <p className="text-[13px] font-bold text-sub">눌러서 들어옴</p>
                    <p className={`mt-1 text-[30px] font-extrabold leading-tight tracking-[-0.03em] ${p.opened === null ? "text-faint" : ""}`}>{p.opened === null ? "—" : `${num(p.opened)}번`}</p>
                    {openNote && <p className="mt-0.5 text-[12.5px] font-semibold text-sub">{openNote}</p>}
                  </div>
                </div>
                <p className="text-[13px] font-semibold leading-relaxed text-sub">못 보냄: {miss.length ? miss.join(", ") : "없음"}</p>
              </div>
            );
          })}
        </div>
        {data.pushOther !== null && <Foot>이번 주 경제 일정·결과 알림처럼 다른 알림을 눌러 들어온 것은 {num(data.pushOther)}번이에요.</Foot>}
      </Block>

      <Block id="ver-title" title="알림 받는 기기와 앱 버전" desc={`지금, 알림을 켠 기기 ${num(devTotal)}대`}>
        {data.devices.length === 0 ? (
          <p className="border-y border-line py-6 text-[14px] font-semibold text-sub">알림을 켠 기기가 없어요</p>
        ) : (
          <div>
            {data.devices.map((d) => {
              const name = `${d.platform === "ios" ? "iOS" : d.platform === "android" ? "Android" : d.platform === "web" ? "웹 알림" : d.platform}${d.version && d.platform !== "web" ? ` ${d.version}` : ""}`;
              return <RowBar key={`${d.platform}-${d.version ?? ""}`} label={name} share={d.n / devMax} value={`${num(d.n)}대`} />;
            })}
          </div>
        )}
      </Block>
    </>
  );
}

"use client";

import { useState } from "react";
import { CheckMark } from "@/components/today/issue/parts";
import { Sheet } from "@/components/ui/Sheet";
import { exDividendText } from "@/lib/ex-dividend";

/**
 * 오늘 일정의 배당락 줄(2026-12-29 시안 '1안 다듬은 판', 사용자가 다른 앱에서 '배당락이뭐야?'를 물어본 캡처를 보냄): 낱말에 점선 밑줄, 줄을 누르면 아래에서 그림 설명이 올라온다.
 * 막대 둘(주식 값 + 배당)로 '오늘 산 사람은 배당이 없다'를 보이고, 알아 둘 것은 체크로. 사라·팔라는 말은 없다. 글은 lib/ex-dividend.ts
 */
export function ExDividendRow({ title, note, when, date }: { title: string; note?: string; when: string; date: string }) {
  const [open, setOpen] = useState(false);
  const t = exDividendText(when, date);
  const [before, after] = title.split(/배당락/, 2);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="block w-full rounded-lg text-left text-ink active:bg-snow">
        <span className="block break-keep text-[16.5px] font-extrabold leading-[1.4] tracking-[-0.035em]">
          {before}
          <span className="underline decoration-mango-deep decoration-dotted decoration-2 underline-offset-[5px]">배당락</span>
          {after}
        </span>
        {note && <span className="mt-px block break-keep text-[14px] font-semibold leading-[1.5] tracking-[-0.02em] text-sub">{note}</span>}
      </button>
      <Sheet
        title="배당락"
        open={open}
        onClose={() => setOpen(false)}
        head={
          <>
            <h2 className="text-[26px] font-black leading-[1.3] tracking-[-0.045em]">배당락</h2>
            <p className="mt-1.5 break-keep text-[17px] font-bold leading-[1.5] tracking-[-0.03em]">
              <span className="insight-mark">{t.mean}</span>
            </p>
          </>
        }
      >
        <div className="pb-1 pt-3">
          <p className="text-[14px] font-semibold text-sub">10만 원짜리 주식, 배당 3,000원이라면</p>
          <Bar who={t.had} got />
          <Bar who={t.not} />
          <p className="mt-5 break-keep text-[15.5px] font-semibold leading-[1.6] tracking-[-0.02em]">{t.why}</p>
          <ul className="mt-6 space-y-3.5 border-t border-line pt-5">
            {t.checks.map((c) => (
              <li key={c} className="flex gap-2.5 break-keep text-[15.5px] font-semibold leading-[1.5] tracking-[-0.02em]">
                <CheckMark />
                <span>{c}</span>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setOpen(false)} className="mt-7 h-[54px] w-full rounded-2xl bg-mango text-[17px] font-extrabold text-[#1F2340]">
            확인
          </button>
        </div>
      </Sheet>
    </>
  );
}

/** 주식 값과 배당 막대 한 줄. 배당이 없으면 그 자리를 점선으로 비워 둔다 */
function Bar({ who, got = false }: { who: string; got?: boolean }) {
  return (
    <div className="mt-[18px]">
      <p className="flex items-baseline justify-between gap-2 text-[15px] font-extrabold tracking-[-0.02em]">
        <span>{who}</span>
        <span className={`text-[13px] font-bold ${got ? "text-mango-deep" : "text-sub"}`}>{got ? "배당 받음" : "배당 없음"}</span>
      </p>
      <div className="mt-2 flex h-12">
        <span className="flex flex-1 items-center rounded-l-[10px] bg-ink pl-4 text-[16px] font-extrabold text-paper">주식 10만 원</span>
        {got ? (
          <span className="grid w-[74px] place-items-center rounded-r-[10px] bg-mango text-[14px] font-extrabold text-[#1F2340]">3,000원</span>
        ) : (
          <span aria-hidden="true" className="w-[74px] rounded-r-[10px] border-[1.5px] border-l-0 border-dashed border-faint" />
        )}
      </div>
    </div>
  );
}

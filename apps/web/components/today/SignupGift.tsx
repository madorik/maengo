"use client";

import { kstDate } from "@maengo/core/kst";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BrandMango } from "@/components/BrandMango";
import { IconCheck } from "@/components/icons";
import { Confetti } from "@/components/ui/Confetti";
import { track } from "@/lib/analytics";

/** 이 기기에서 본 가입 선물(받은 시각). 같은 선물은 한 번만 띄운다 */
const SEEN_KEY = "maengo_signup_gift_seen";
/** 가입 선물을 이 기기에서 본 날(KST). 다시 온 사람 핫부스터(components/premium/BoosterPopup.tsx)는 이 날 뒤에 뜬다(2026-12-09) */
const SEEN_ON_KEY = "maengo_signup_gift_seen_on";

/**
 * 가입 선물(7일 무료 체험 권유)을 앞선 날 이 기기에서 봤는지. 다시 온 사람 핫부스터가 같은 날 체험 권유와 겹치지 않게 본다.
 * 날짜를 남기기 전(2026-12-09 전)에 본 선물은 앞선 날 본 것으로 친다. 저장소를 못 쓰면 false
 */
export function signupGiftSeenBefore(gift: { at: string }): boolean {
  try {
    if (localStorage.getItem(SEEN_KEY) !== gift.at) return false;
    const on = localStorage.getItem(SEEN_ON_KEY);
    return !on || on < kstDate();
  } catch {
    return false;
  }
}

const subscribe = () => () => {};
/** 다른 권유·창이 떠 있는지(있으면 닫힐 때까지 기다린다) */
const busy = () => document.querySelector("dialog[open], [data-push-offer], [data-listen-offer], [data-feature-tour], [data-urgent-toast]") !== null;
/** 다 들은 뒤 이만큼 있다가 본다(들은 직후 알림 묻기가 0.8초 뒤 먼저 자리 잡게) */
const SHOW_DELAY_MS = 2000;
const seenHere = () => {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
};

/**
 * 가입 환영 팝업: 한 번 알린다(오늘 화면, 최근 7일 안에 가입한 회원. lib/server/wallet.ts recentSignupGift로 가입 시각을 본다).
 * 2026-11-12 맹고(재화)를 걷어 내서 '맹고를 지갑에 넣었다'는 말과 동전은 뺐다. 닫으면 이 기기에서는 다시 안 뜬다.
 * '네, 써 볼게요'는 요금제(/premium?trial=1)로 보내 7일 무료 체험 안내를 띄운다. '다음에'나 바깥을 누르면 그냥 닫힌다.
 * 기능 안내(FeatureTour)를 본 뒤, 브리핑을 다 들었을 때 오늘 화면에서 뜬다(TodayList).
 * 2026-12-19 온보딩 점검 6번: 버튼이 '무료로 시작해보기' 하나뿐이라 닫는 길이 안 보였다(바깥·뒤로만). 묻고 답하는 꼴(사용자 12-02)로 '네, 써 볼게요' / '다음에'.
 * 들은 직후 알림 묻기(AppPushOffer)·듣기 권유·기능 안내·다른 창이 떠 있으면 닫힐 때까지 기다린다: 다시 오게 하는 알림 묻기가 먼저다(한 순간에 하나만)
 * 2026-12-25 온보딩 점검 5번(사용자 '5번은 너가 알아서해봐'): 'Premium을 7일 동안'만 있어 무엇을 써 보는지 몰랐다(체험 5명 중 3명이 일찍 해지).
 * 프리미엄 강점 둘(결과 알림·장중 급변 왜, 2026-12-25 강점 정리)을 체크 줄로 붙였다(상자 없이 망고 체크, 2026-12-04 사용자)
 */
const BENEFITS = ["이번 주 일정, 결과가 나오는 순간 알림", "장이 흔들리면 왜 그런지까지 1분 브리핑"];
export function SignupGift({ gift }: { gift: { amount: number; at: string } }) {
  // 서버에서는 그리지 않는다(봤는지는 이 기기만 안다)
  const seen = useSyncExternalStore(subscribe, seenHere, () => gift.at);
  const [closed, setClosed] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const show = seen !== gift.at && !closed;

  useEffect(() => {
    if (!show) return;
    let t = window.setTimeout(function check() {
      const d = ref.current;
      if (!d || d.open) return;
      if (busy()) {
        t = window.setTimeout(check, 1000);
        return;
      }
      d.showModal();
    }, SHOW_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [show]);

  if (!show) return null;
  const done = () => {
    try {
      localStorage.setItem(SEEN_KEY, gift.at);
      localStorage.setItem(SEEN_ON_KEY, kstDate());
    } catch {}
    setClosed(true);
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby="signup-gift-title"
      onClose={done}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close();
      }}
      className="m-auto w-[min(340px,calc(100vw-40px))] max-w-none overflow-visible bg-transparent p-0"
    >
      <div className="pop overflow-hidden rounded-[28px] bg-paper text-center text-ink shadow-[0_24px_60px_rgb(31_35_64/0.35)]">
        {/* 축하 영역: 회색 면 위에 색종이, 맹고 캐릭터가 있던 자리에 새 앱 아이콘 (2026-11-26 사용자: 캐릭터 자리에 새 앱 아이콘) */}
        <div aria-hidden="true" className="keep-light relative h-[168px] bg-snow">
          <Confetti />
          <div className="absolute left-1/2 top-6 -translate-x-1/2">
            <BrandMango className="size-[120px]" />
          </div>
        </div>

        <div className="px-6 pb-6 pt-5">
          <h2 id="signup-gift-title" className="text-[20px] font-black leading-[1.45] tracking-[-0.03em]">
            가입을 환영해요!
            <br />
            {/* '써 / 보시겠어요'처럼 갈리지 않게 뜻 덩어리로 끊는다 */}
            Premium을 7일 동안 <span className="whitespace-nowrap">무료로 써 보시겠어요?</span>
          </h2>
          <ul className="mx-auto mt-4 w-fit space-y-2 text-left">
            {BENEFITS.map((t) => (
              <li key={t} className="flex items-center gap-2.5 text-[15px] font-bold leading-snug tracking-[-0.02em]">
                <span aria-hidden="true" className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-mango text-[#1F2340]">
                  <IconCheck className="size-3.5" />
                </span>
                {t}
              </li>
            ))}
          </ul>
          {/* Premium 유도(2026-11-06): 요금제로 가서 무료 체험 안내 팝업을 바로 띄운다(PremiumBuy autoTrial) */}
          <button
            type="button"
            autoFocus
            onClick={() => {
              ref.current?.close();
              track("upsell_click", { where: "signup_gift" });
              router.push("/premium?trial=1&from=signup_gift");
            }}
            className="btn mt-5 min-h-[52px] w-full text-[17px]"
          >
            네, 써 볼게요
          </button>
          <button type="button" onClick={() => ref.current?.close()} className="mt-1 min-h-12 w-full text-[15px] font-extrabold text-sub hover:underline">
            다음에
          </button>
        </div>
      </div>
    </dialog>
  );
}

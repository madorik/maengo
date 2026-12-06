import type { Metadata } from "next";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { signIn } from "../actions";
import { MangoIcon } from "@/components/MangoIcon";
import { LoginButtons, type LoginTone } from "./LoginButtons";
import { youtubeInterestsEnabled } from "@/lib/server/youtube-interests";
import anchorFemale from "./anchor-female.webp";
import anchorMale from "./anchor-male.webp";

export const metadata: Metadata = { title: "로그인", robots: { index: false, follow: true } };

type Props = { searchParams: Promise<{ error?: string; deleted?: string }> };

/**
 * 로그인 첫 화면 사진(2026-12-06 사용자 '앱의 정체성이 드러나게' → 실사 AI 앵커 시안 A·B를 고르고 'A, B 사진 랜덤으로').
 * 경제 뉴스 스튜디오에서 브리핑하는 AI 가상 앵커(gemini-3-pro-image로 만든 사람, 실제 인물 아님).
 * A(여자)는 사진이 아래로 바탕색에 스며들고 글·버튼이 바탕 위에, B(남자)는 사진이 화면 가득 아래가 어두워지며 흰 글·흰 버튼
 */
const LOOKS: { id: "female" | "male"; src: StaticImageData; tone: LoginTone; position: string }[] = [
  { id: "female", src: anchorFemale, tone: "light", position: "50% 30%" },
  { id: "male", src: anchorMale, tone: "dark", position: "50% 45%" },
];
/** 열 때마다 둘 중 하나(서버에서 고르니 화면 그리기가 어긋나지 않는다) */
const pickLook = () => LOOKS[Math.floor(Math.random() * LOOKS.length)]!;

// 로그인: 앵커 사진, 로고와 대표 문장, 버튼, 맨 아래 약관 동의(소개는 / 페이지가 한다)
export default async function LoginPage({ searchParams }: Props) {
  const { error, deleted } = await searchParams;
  const look = pickLook();
  const dark = look.tone === "dark";

  const body = (
    <>
      <Link href="/" aria-label="맹고 소개 보기" className={`flex w-fit items-center gap-2 no-underline ${dark ? "text-white" : "text-ink"}`}>
        <MangoIcon className="size-7" />
        <span className="text-[20px] font-black tracking-[-0.04em]">맹고</span>
      </Link>
      {/* 대표 문장 '오늘의 경제 뉴스, 앵커가 브리핑해요'(2026-12-06 사용자: 앵커 사진과 함께 '오늘의 경제 뉴스 / 앵커 브리핑 느낌으로' 후보 중 1번).
          11-29~12-06엔 스토어 제목과 같은 '오늘 경제 핵심 요약, 출퇴근길 듣기', 11-12~11-29엔 '내 관심 분야 소식, 오늘 뉴스(경제) 핵심 요약' */}
      <h1 className={`mt-3 text-[26px] leading-[1.3] font-extrabold tracking-[-0.03em] ${dark ? "text-white" : "text-ink"}`}>
        오늘의 경제 뉴스
        <br />
        앵커가 브리핑해요
      </h1>

      <form action={signIn} className="mt-6 flex flex-col gap-3">
        {deleted && (
          <p role="status" className={`text-center text-[14px] font-bold ${dark ? "text-[#7EE2A8]" : "text-leaf"}`}>
            계정을 삭제했어요. 그동안 맹고를 써 주셔서 고마워요.
          </p>
        )}
        {error && (
          <p role="alert" className={`text-center text-[14px] font-bold ${dark ? "text-[#FF9AA0]" : "text-cherry"}`}>
            로그인을 마치지 못했어요. 다시 눌러 주세요.
          </p>
        )}
        <LoginButtons youtube={youtubeInterestsEnabled()} tone={look.tone} anchor={look.id} />
      </form>
      {/* 로그인 없이 둘러보기(app/try, 2026-11-07)는 2026-11-29 사용자 '로그인 없이 둘러보기 제거해'로 없앴다.
          약관 동의 문구는 맨 아래(2026-12-03 사용자 '계속하면 이용약관에 동의해요 문구는 하단으로') */}
      {/* 2026-12-06 사용자 '버튼이랑 맹고 텍스트를 위로' → '버튼 위치 동일하게, 남자 것에 맞추고 살짝 더 내려': 두 화면 모두 아래 기준으로
          약관 문구 위 같은 간격에 로고·문장·버튼을 둔다(사진과 상관없이 버튼 자리가 같다) */}
      <p className={`mt-[13dvh] text-center text-[13px] font-medium leading-relaxed ${dark ? "text-white/70" : "text-sub"}`}>
        계속하면{" "}
        <Link href="/terms" className={`font-bold underline ${dark ? "text-white/80" : "text-sub"}`}>
          이용약관
        </Link>
        과{" "}
        <Link href="/privacy" className={`font-bold underline ${dark ? "text-white/80" : "text-sub"}`}>
          개인정보 처리방침
        </Link>
        에 동의하게 돼요.
      </p>
    </>
  );
  // AI로 만든 사람 사진이라 사진 구석에 작게 밝혀 둔다
  const aiNote = <span className="absolute top-3 right-4 text-[11px] font-semibold text-white/75 [text-shadow:0_1px_2px_rgb(0_0_0/0.4)]">AI 가상 앵커</span>;
  // 사진은 상태 표시줄 아래부터(앱에서 상태 표시줄 글자가 사진에 묻히지 않게, 그 칸은 바탕색)
  const photo = (
    <Image src={look.src} alt="" priority fill sizes="(max-width: 440px) 100vw, 440px" className="object-cover" style={{ objectPosition: look.position }} />
  );

  if (!dark)
    return (
      <div className="mx-auto flex min-h-dvh max-w-[440px] flex-col pt-[env(safe-area-inset-top)]">
        <div className="relative h-[54dvh] max-h-[540px] min-h-[280px] shrink-0 overflow-hidden">
          {photo}
          <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_55%,var(--color-paper)_100%)]" />
          {aiNote}
        </div>
        <div className="relative -mt-10 flex flex-1 flex-col justify-end px-6 pb-[max(20px,env(safe-area-inset-bottom))]">{body}</div>
      </div>
    );
  // 남자 앵커도 여자처럼 사진 틀 안에 상체·손까지(2026-12-06 사용자 '여자 아나운서처럼 상체랑 손까지 보이게'). 화면 가득 덮으면 확대돼 손이 잘렸다.
  // 바탕·글·버튼만 어둡게(사진 아래가 어두운 바탕으로 스며든다), 버튼 자리는 A와 같다
  return (
    <div className="min-h-dvh bg-[#0E1018]">
      <div className="h-[env(safe-area-inset-top)] bg-paper" />
      <div className="mx-auto flex min-h-[calc(100dvh-env(safe-area-inset-top))] max-w-[440px] flex-col">
        <div className="relative h-[54dvh] max-h-[540px] min-h-[280px] shrink-0 overflow-hidden">
          {photo}
          <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_55%,#0E1018_100%)]" />
          {aiNote}
        </div>
        <div className="relative -mt-10 flex flex-1 flex-col justify-end px-6 pb-[max(20px,env(safe-area-inset-bottom))]">{body}</div>
      </div>
    </div>
  );
}

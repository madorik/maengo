import type { Metadata } from "next";
import Link from "next/link";
import { signIn } from "../actions";
import { MangoIcon } from "@/components/MangoIcon";
import { demoLoginEnabled } from "@/lib/server/demo";
import { LoginButtons } from "./LoginButtons";
import { youtubeInterestsEnabled } from "@/lib/server/youtube-interests";

export const metadata: Metadata = { title: "로그인", robots: { index: false, follow: true } };

type Props = { searchParams: Promise<{ error?: string; deleted?: string }> };

// 로그인: 로고와 한 줄 소개, 버튼만 둔다(소개는 / 페이지가 한다)
export default async function LoginPage({ searchParams }: Props) {
  const { error, deleted } = await searchParams;
  return (
    <div className="mx-auto flex min-h-dvh max-w-[400px] flex-col px-6 pt-[max(32px,env(safe-area-inset-top))] pb-[max(20px,env(safe-area-inset-bottom))]">
      {/* 로고·소개·버튼은 가운데, 약관 동의 문구는 맨 아래(2026-12-03 사용자 '계속하면 이용약관에 동의해요 문구는 하단으로') */}
      <div className="flex flex-1 flex-col justify-center">
        <Link href="/" aria-label="맹고 소개 보기" className="mx-auto flex flex-col items-center no-underline">
          <MangoIcon className="size-16" />
          <span className="mt-3 inline-flex items-center gap-2 text-[32px] font-black tracking-[-0.04em] text-mango-deep">
            맹고
          </span>
        </Link>
        {/* 대표 문장은 스토어 제목과 같은 '오늘 경제 핵심 요약, 출퇴근길 듣기'(2026-11-29 사용자 '로그인 페이지 문구도 이번에 바꾼 걸로'). 11-12~11-29엔 '내 관심 분야 소식, 오늘 뉴스(경제) 핵심 요약' */}
        <h1 className="mt-2 text-center text-[16px] font-semibold text-sub">오늘 경제 핵심 요약, 출퇴근길 듣기</h1>

        <form action={signIn} className="mt-10 flex flex-col gap-3">
          {deleted && (
            <p role="status" className="text-center text-[14px] font-bold text-leaf">
              계정을 삭제했어요. 그동안 맹고를 써 주셔서 고마워요.
            </p>
          )}
          {error && (
            <p role="alert" className="text-center text-[14px] font-bold text-cherry">
              로그인을 마치지 못했어요. 다시 눌러 주세요.
            </p>
          )}
          <LoginButtons demo={demoLoginEnabled()} youtube={youtubeInterestsEnabled()} />
        </form>
      </div>
      {/* 로그인 없이 둘러보기(app/try, 2026-11-07)는 2026-11-29 사용자 '로그인 없이 둘러보기 제거해'로 없앴다 */}
      <p className="mt-6 text-center text-[13px] font-medium leading-relaxed text-sub">
        계속하면{" "}
        <Link href="/terms" className="font-bold text-sub underline">
          이용약관
        </Link>
        과{" "}
        <Link href="/privacy" className="font-bold text-sub underline">
          개인정보 처리방침
        </Link>
        에 동의하게 돼요.
      </p>
    </div>
  );
}

import type { Metadata } from "next";
import { AbilitiesScreen } from "@/components/abilities/AbilitiesScreen";
import { FreshOnShow } from "@/components/app/FreshOnShow";
import { abilitiesView } from "@/lib/server/abilities";
import { requireProfile } from "@/lib/server/session";

export const metadata: Metadata = { title: "내 경제 능력치" };

/** 내 경제 능력치(2026-12-02 사용자). 계정 메뉴와 출퇴근 도장을 누르면 온다. 보기는 components/abilities/AbilitiesScreen.tsx */
export default async function AbilitiesPage() {
  const profile = await requireProfile();
  const v = await abilitiesView(profile);
  return (
    <>
      {/* 도장·점수는 다른 화면에서 바뀐다: 받아 둔 화면이 오래면 뒤에서 새로 받는다(2026-12-09 다녀온 화면 기억 5분) */}
      <FreshOnShow at={new Date().getTime()} />
      <AbilitiesScreen v={v} />
    </>
  );
}

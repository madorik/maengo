import type { Metadata } from "next";
import { AbilitiesScreen } from "@/components/abilities/AbilitiesScreen";
import { abilitiesView } from "@/lib/server/abilities";
import { requireProfile } from "@/lib/server/session";

export const metadata: Metadata = { title: "내 경제 능력치" };

/** 내 경제 능력치(2026-12-02 사용자). 계정 메뉴와 출퇴근 도장을 누르면 온다. 보기는 components/abilities/AbilitiesScreen.tsx */
export default async function AbilitiesPage() {
  const profile = await requireProfile();
  return <AbilitiesScreen v={await abilitiesView(profile)} />;
}

"use client";

import { useRouter } from "next/navigation";
import { usePlayer } from "@/components/providers/PlayerProvider";

/**
 * '브리핑 듣기'를 누르면 화면을 옮기지 않고 바로 오늘 브리핑을 튼다(2026-12-02 사용자 '브리핑 듣기 누르면 바로 재생시켜줘').
 * 탭 안에서 플레이어를 불러야 iOS에서도 소리가 난다. 들을 수 없는 상태면 오늘 화면으로 보낸다.
 * 소리가 나면 그날 첫 소식이라 출퇴근 도장도 그 자리에서 찍힌다
 */
export function ListenNowButton({ className = "", children = "브리핑 듣기" }: { className?: string; children?: React.ReactNode }) {
  const player = usePlayer();
  const router = useRouter();
  const playing = player.status === "playing" && !player.playlist;
  return (
    <button
      type="button"
      onClick={() => {
        if (!player.enabled) return router.push("/today");
        player.playToday();
      }}
      disabled={playing}
      className={className}
    >
      {playing ? "듣는 중" : children}
    </button>
  );
}

import Image from "next/image";
import anchorFemale from "@/app/login/anchor-female.webp";
import anchorMale from "@/app/login/anchor-male.webp";

// 동그라미 속 앵커 얼굴(소개 첫 화면·로그인 화면과 같은 값: 두 얼굴 높이·크기를 남자에 맞춤).
// 앱을 열 때 듣기 권유 카드(ListenOffer)와 아래 고정 듣기 막대(ListenWidget, 2026-12-19 시안 A2. 그 전엔 이슈 분석 옆 '앵커 브리핑' 버튼, 2026-12-12 사용자 '여기 아이콘도 여자/남자 이미지로 바꿔줘')가 같이 쓴다
const FACES = {
  f: { src: anchorFemale, at: "58% 32%", zoom: 2.5 },
  m: { src: anchorMale, at: "52% 30%", zoom: 2.1 },
} as const;

/** 고른 목소리(f·m)의 앵커 얼굴. 크기·테두리는 className으로. 글자 옆 장식이라 읽지 않는다(alt 없음) */
export function AnchorFace({ voice, className = "", sizes = "120px" }: { voice: string; className?: string; sizes?: string }) {
  const face = FACES[voice === "m" ? "m" : "f"];
  return (
    <span aria-hidden="true" className={`relative shrink-0 overflow-hidden rounded-full bg-[#151833] ${className}`}>
      <Image src={face.src} alt="" fill sizes={sizes} className="object-cover" style={{ objectPosition: face.at, transformOrigin: face.at, scale: face.zoom }} />
    </span>
  );
}

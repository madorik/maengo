/**
 * 증감 글('▲0.67%p'·'▼ 5.2%')을 부호로 그린다: 오르면 '+', 내리면 '−'(빼기 기호), 색은 오르면 빨강·내리면 파랑.
 * 2026-12-04 사용자 '▲▼ 이건 너무 촌스러워서 그래. 모두 다 다른 걸로 바꿔' → 화살표 아이콘 시안 다섯 가지 중 'E 기호만(+ −)'(토스처럼 아이콘 없이).
 * 글 데이터 안의 ▲·▼는 방향 표시로 그대로 두고(만드는 곳·판단하는 곳이 많다), 화면에 그릴 때만 바꾼다. 글자로만 쓸 수 있는 곳(SVG 글)은 signGlyph.
 * tone: market(부호에 오르면 빨강·내리면 파랑, 기본) · navy(남색 칸 위 밝은 빨강·파랑, 숫자는 흰색) · inherit(둘레 글자색 그대로 — 부모가 이미 빨강·파랑일 때)
 */
export function Signed({ text, tone = "market" }: { text: string; tone?: "market" | "navy" | "inherit" }) {
  if (!/[▲▼]/.test(text)) return <>{text}</>;
  const parts = text.split(/([▲▼])\s?/);
  return (
    <>
      {parts.map((p, i) => {
        if (p !== "▲" && p !== "▼") return p;
        const up = p === "▲";
        const color = tone === "inherit" ? "" : tone === "navy" ? (up ? "text-[#FF5C66]" : "text-[#5B9BFF]") : up ? "text-rise" : "text-fall";
        return (
          <span key={i} className={color}>
            {up ? "+" : "−"}
          </span>
        );
      })}
    </>
  );
}

/** SVG 글처럼 글자만 되는 곳: ▲·▼ → +·− */
export const signGlyph = (s: string) => s.replace(/▲\s?/g, "+").replace(/▼\s?/g, "−");

/** 화면 읽기 글: ▲·▼ → '오름'·'내림' */
export const spokenSign = (s: string) => s.replace(/▲\s?/g, "오름 ").replace(/▼\s?/g, "내림 ");

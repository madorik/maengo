import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SITE_TITLE } from "@/lib/site";

// 링크를 공유할 때 보이는 카드 이미지(1200×630). 빌드 때 한 번 만든다.
// 한글을 그리려면 글꼴이 필요해서 Pretendard OTF를 직접 넣는다.
// 2026-11-29 스토어 제목과 같은 말, 바탕은 연노랑 대신 스토어 이미지·QR과 같은 망고색(사용자 'og도 수정해야 해', 연노랑 바탕은 쓰지 않는다)
export const alt = SITE_TITLE;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const fonts = join(process.cwd(), "node_modules/pretendard/dist/public/static");
  const [black, bold, icon] = await Promise.all([
    readFile(join(fonts, "Pretendard-Black.otf")),
    readFile(join(fonts, "Pretendard-Bold.otf")),
    readFile(join(process.cwd(), "app/icon.svg"), "utf8"),
  ]);
  const iconSrc = `data:image/svg+xml;base64,${Buffer.from(icon).toString("base64")}`;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 56, padding: "64px 80px", background: "#FFC23D", fontFamily: "Pretendard" }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ fontSize: 44, fontWeight: 900, color: "#1F2340", letterSpacing: -1.5 }}>맹고</div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 18, fontSize: 64, fontWeight: 900, color: "#1F2340", lineHeight: 1.15, letterSpacing: -3 }}>
            <span>오늘 경제 핵심 요약</span>
            <span>출퇴근길 듣기</span>
          </div>
          {/* 한글은 글자 단위로 줄이 바뀌어서 두 줄로 직접 나눈다 */}
          <div style={{ display: "flex", flexDirection: "column", marginTop: 30, fontSize: 34, fontWeight: 700, color: "#5A4310", lineHeight: 1.4 }}>
            <span>경제 뉴스 핵심만 요약해 읽어 드리고</span>
            <span>월요일엔 이번 주 경제 일정까지</span>
          </div>
        </div>
        <img src={iconSrc} width={340} height={340} alt="" style={{ borderRadius: 76, boxShadow: "0 16px 0 #0E1126" }} />
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Pretendard", data: black, weight: 900, style: "normal" },
        { name: "Pretendard", data: bold, weight: 700, style: "normal" },
      ],
    },
  );
}

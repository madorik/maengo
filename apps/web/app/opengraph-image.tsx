import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SITE_TITLE } from "@/lib/site";

// 링크를 공유할 때 보이는 카드 이미지(1200×630). 빌드 때 한 번 만들고, 운영에서 다시 그릴 때도 있다(그때 쓸 파일은 next.config에서 함수에 넣는다).
// 한글을 그리려면 글꼴이 필요해서 Pretendard OTF를 직접 넣는다.
// 2026-11-29 스토어 제목과 같은 말, 바탕은 망고색(연노랑 바탕은 쓰지 않는다).
// 2026-12-07 앵커 판(사용자 'og는 새로 만들자 ai 여자 앵커가 나오는것도 좋겟네'): 소개 첫 화면과 같은 남색 방송 스튜디오 바탕에
// 왼쪽은 AI 가상 여자 앵커(로그인·소개와 같은 사진, 실제 인물 아님이라 'AI 가상 앵커'를 적는다, 사용자 '여자를 왼쪽에 두면안돼?'), 오른쪽은 첫 화면 제목 '오늘의 경제 뉴스, AI 앵커가 브리핑해 줘요'.
// 사진은 app/login/anchor-female.webp를 앵커가 왼쪽 가운데쯤 오게 잘라 둔 JPEG(app/_og/anchor-female.jpg, ImageResponse가 webp를 못 읽는다). 앵커 시선이 글 쪽(오른쪽)을 향한다
export const alt = SITE_TITLE;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const NAVY = "#1F2340";

export default async function OpengraphImage() {
  // 글꼴은 공유 소식 카드(app/s/[token])와 같이 assets/fonts에서. node_modules/pretendard는 배포된 함수에 없어 다시 그릴 때 ENOENT가 났다
  // (2026-12-07 운영 로그 하루 5번, next.config outputFileTracingIncludes)
  const fonts = join(process.cwd(), "assets/fonts");
  const [black, bold, icon, anchor] = await Promise.all([
    readFile(join(fonts, "Pretendard-Black.otf")),
    readFile(join(fonts, "Pretendard-Bold.otf")),
    readFile(join(process.cwd(), "app/icon.svg"), "utf8"),
    readFile(join(process.cwd(), "app/_og/anchor-female.jpg")),
  ]);
  const iconSrc = `data:image/svg+xml;base64,${Buffer.from(icon).toString("base64")}`;
  const anchorSrc = `data:image/jpeg;base64,${anchor.toString("base64")}`;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: NAVY, fontFamily: "Pretendard" }}>
        <img src={anchorSrc} width={600} height={630} alt="" style={{ position: "absolute", top: 0, left: 0 }} />
        {/* 사진 오른쪽 끝을 남색으로 녹여 글 칸과 잇는다 */}
        <div style={{ position: "absolute", top: 0, left: 0, width: 600, height: 630, background: `linear-gradient(270deg, ${NAVY} 0%, rgba(31,35,64,0.86) 16%, rgba(31,35,64,0) 50%)` }} />
        <div style={{ position: "absolute", top: 26, left: 30, fontSize: 20, fontWeight: 700, color: "rgba(255,255,255,0.86)" }}>AI 가상 앵커</div>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 660, height: "100%", marginLeft: 540, paddingRight: 56 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <img src={iconSrc} width={52} height={52} alt="" style={{ borderRadius: 12 }} />
            <span style={{ fontSize: 36, fontWeight: 900, color: "#FFFFFF", letterSpacing: -1 }}>맹고</span>
          </div>
          {/* 한글은 글자 단위로 줄이 바뀌어서 두 줄로 직접 나눈다. 'AI 앵커'의 망고 글자는 소개 첫 화면과 같다 */}
          <div style={{ display: "flex", flexDirection: "column", marginTop: 30, fontSize: 66, fontWeight: 900, color: "#FFFFFF", lineHeight: 1.16, letterSpacing: -3 }}>
            <span>오늘의 경제 뉴스</span>
            <div style={{ display: "flex" }}>
              <span style={{ color: "#FFC23D" }}>AI 앵커</span>
              <span>가 브리핑해 줘요</span>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 30, fontSize: 30, fontWeight: 700, color: "#CECFD5", lineHeight: 1.45 }}>
            <span>출퇴근길 하루 두 번, 핵심만 귀로 듣고</span>
            <span>월요일엔 이번 주 경제 일정까지</span>
          </div>
        </div>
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

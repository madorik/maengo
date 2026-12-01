import type { Metadata } from "next";
import { Landing } from "@/components/landing/Landing";
import { APP_STORE_ID, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, appUrl, ogImages } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
  // 상대 "/"은 metadataBase(/maengo) 뒤에 슬래시가 붙어 /maengo/가 되므로 전체 주소로 준다
  alternates: { canonical: appUrl("/") },
  // 공유 카드도 이 페이지 주소로(layout은 og:url을 두지 않는다). og를 주면 파일 이미지를 물려받지 못해 이미지도 넣는다
  openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title: SITE_TITLE, description: SITE_DESCRIPTION, url: appUrl("/"), images: ogImages() },
  // 아이폰 사파리에서 위쪽에 '앱 열기/받기' 배너(2026-11-06 iOS 출시)
  itunes: { appId: APP_STORE_ID },
};

// 소개 페이지. 누구나 볼 수 있는 정적 페이지다(로그인 여부에 따른 버튼은 AuthLink가 브라우저에서 바꾼다).
// 요금·플랜 숫자는 plans 표에서 읽어 10분마다 새로 만든다
export const revalidate = 600;

export default function Home() {
  return <Landing />;
}

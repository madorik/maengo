import type { CapacitorConfig } from "@capacitor/cli";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// 앱은 배포된 웹을 띄운다(APP_PLAN.md 3장). 개발 때는 CAP_SERVER_URL=http://<맥 LAN IP>:3100 으로 로컬 서버를 띄운다.
// 이 값은 `cap sync`/`cap copy` 때 네이티브 프로젝트에 들어가므로, 바꾸면 다시 sync한다. cap 명령은 이 폴더에서 실행한다.
// 운영 맹고는 회사 도메인의 /maengo 경로에 있다(packages/core/src/site.ts)
const serverUrl = (process.env.CAP_SERVER_URL || "https://watalabs.com/maengo").replace(/\/+$/, "");
const { version } = JSON.parse(readFileSync(resolve("package.json"), "utf8")) as { version: string };

// 웹을 못 불러올 때 뜨는 안내 화면. "다시 시도"로 돌아갈 주소를 넣어 www/index.html로 만든다(www는 gitignore).
// 안드로이드의 안내 화면에는 Capacitor가 주입되지 않고 같은 폴더의 다른 파일도 못 읽어서 HTML에 직접 넣는다.
mkdirSync(resolve("www"), { recursive: true });
writeFileSync(resolve("www/index.html"), readFileSync(resolve("offline.html"), "utf8").replace("__SERVER_URL__", JSON.stringify(serverUrl)));

const config: CapacitorConfig = {
  appId: "kr.maengo.app",
  appName: "맹고",
  webDir: "www",
  backgroundColor: "#FFFFFF",
  server: {
    url: serverUrl,
    // 개발 서버(http)만. sync 때 생성되는 매니페스트에만 들어가고 운영 URL로 다시 sync하면 빠진다
    cleartext: serverUrl.startsWith("http:"),
    // 연결이 없거나(양쪽) 첫 화면이 HTTP 오류일 때(안드로이드) 띄운다
    errorPath: "index.html",
  },
  // 웹이 앱 요청을 알아보는 표시(apps/web/lib/app-client.ts)
  ios: { appendUserAgent: `MaengoApp/${version} (ios)` },
  // 시험 빌드만: CAP_WEBVIEW_DEBUG=1이면 릴리스 빌드에서도 크롬으로 웹뷰를 들여다본다(알림 등록 확인용, 2026-11-11). 운영 빌드엔 켜지 않는다
  android: { appendUserAgent: `MaengoApp/${version} (android)`, ...(process.env.CAP_WEBVIEW_DEBUG === "1" ? { webContentsDebuggingEnabled: true } : {}) },
  // @capacitor-firebase/messaging의 SwiftPM 패키지 이름 충돌을 피한다(플러그인 README, Capacitor CLI 8.4+)
  experimental: { ios: { spm: { packageOptions: { "@capacitor-firebase/messaging": { symlink: true } } } } },
  plugins: {
    // 웹은 이미 viewport-fit=cover + env(safe-area-inset-*)를 쓴다. native는 그 값을 맞게 채워 준다(옛 웹뷰는 여백으로 대신)
    // 상태 표시줄 글자색은 처음엔 기기 테마를 따르고, 웹이 붙으면 고른 테마로 맞춘다(apps/web/components/ThemeSync.tsx)
    SystemBars: { insetsHandling: "native", initialViewportFitValueHint: "cover", style: "DEFAULT" },
    // 웹이 화면에 붙으면 바로 숨긴다(apps/web/lib/native/shell.ts). 웹을 못 불러와도 3초 뒤엔 숨는다
    // 로딩 화면 F(2026-12-03): 시스템 로딩 화면은 붙잡지 않고(0) 바로 앱이 그리는 로딩 화면이 이어받는다(안드로이드 LaunchCoverView.java, iOS LaunchCover.swift).
    // 플러그인 그림을 띄우면 그 위를 덮어 버려서 0으로 둔다. 웹의 SplashScreen.hide()는 그대로 둬도 아무 일 없다
    SplashScreen: { launchShowDuration: 0, launchAutoHide: true, launchFadeOutDuration: 0, backgroundColor: "#1B1F3B", showSpinner: false },
    // 앱 알림(FCM). 앱을 보고 있을 때 온 알림도 iOS에서 배너·소리로 보여 준다(apps/web/lib/native/push.ts)
    FirebaseMessaging: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;

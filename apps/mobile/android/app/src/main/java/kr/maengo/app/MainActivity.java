package kr.maengo.app;

import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    /** 웹 첫 화면이 뜰 때까지 덮는 로딩 화면(로딩 화면 F, 2026-12-03) */
    private LaunchCoverView cover;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 앱 안에 둔 플러그인은 super.onCreate 전에 등록한다
        registerPlugin(MaengoMediaPlugin.class);
        registerPlugin(MaengoWidgetPlugin.class);
        registerPlugin(MaengoReviewPlugin.class);
        registerPlugin(MaengoSettingsPlugin.class);
        registerPlugin(LaunchCoverPlugin.class);
        // 안드로이드 12+ 시스템 로딩 화면은 기본대로 두면 흐려졌다가 앱이 나타나 가운데 표시가 0.4초쯤 꺼졌다 켜진다.
        // 아래 로딩 화면(LaunchCoverView)이 같은 자리에 같은 표시를 그리니 앱 첫 그림이 준비되는 대로 바로 걷는다(에뮬레이터 녹화에서 한 장면 이하, 2026-12-03)
        if (savedInstanceState == null) {
            SplashScreen.installSplashScreen(this).setOnExitAnimationListener(v -> v.remove());
        }
        super.onCreate(savedInstanceState);

        // 로딩 화면: 시스템 로딩 화면(가운데 솟는 표시)이 걷히면 같은 자리에서 이어서 덮는다. 웹이 첫 화면을 붙이면 LaunchCover.hide()로 걷고,
        // 웹이 부르지 않아도(예전 웹) 페이지를 다 불러오고 1.5초 뒤, 못 불러왔으면 바로, 아무리 늦어도 12초에 걷는다
        if (savedInstanceState == null) {
            cover = new LaunchCoverView(this);
            addContentView(cover, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            bridge.addWebViewListener(
                new WebViewListener() {
                    @Override
                    public void onPageLoaded(WebView webView) {
                        hideLaunchCover(1500);
                    }

                    @Override
                    public void onReceivedError(WebView webView) {
                        hideLaunchCover(0);
                    }
                }
            );
            cover.postDelayed(() -> hideLaunchCover(0), 12000);
        }

        // 웹을 못 불러와 안내 화면(www/index.html)이 떠 있을 때 뒤로 가기는 앱을 내린다.
        // 안내 화면에는 웹의 뒤로 가기 처리(apps/web/lib/native/shell.ts)가 없고, 기본 처리는 실패한 주소로 되돌아가 안내 화면이 다시 뜬다.
        // 나중에 더한 콜백이 먼저 불리므로(App 플러그인 것보다 앞) 안내 화면이 아니면 다음 콜백에 넘긴다.
        getOnBackPressedDispatcher()
            .addCallback(
                this,
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        String url = bridge.getWebView().getUrl();
                        if (url != null && url.equals(bridge.getErrorUrl())) {
                            moveTaskToBack(true);
                            return;
                        }
                        setEnabled(false);
                        getOnBackPressedDispatcher().onBackPressed();
                        setEnabled(true);
                    }
                }
            );
    }

    /** 로딩 화면을 걷는다(delayMs 뒤). 이미 걷혔으면 아무것도 안 한다 */
    public void hideLaunchCover(long delayMs) {
        LaunchCoverView c = cover;
        if (c == null) return;
        if (delayMs > 0) {
            c.postDelayed(() -> hideLaunchCover(0), delayMs);
            return;
        }
        cover = null;
        c.hide();
    }

    @Override
    public void onPause() {
        super.onPause();
        // 웹뷰는 쿠키를 몇십 초마다 몰아서 디스크에 쓴다. 백그라운드로 갈 때 바로 써 두어야
        // 그 사이 앱이 종료돼도 로그인 세션·화면 설정 쿠키가 남는다(Capacitor는 따로 하지 않는다)
        CookieManager.getInstance().flush();
    }
}

import AuthenticationServices
import Capacitor
import UIKit

// 앱 로그인(APP_PLAN.md 2단계, 시스템 브라우저 + 딥링크). 구글은 웹뷰 안 로그인을 막아서
// 로그인 주소를 ASWebAuthenticationSession(사파리)으로 열고, kr.maengo.app://auth/callback?code=… 로 돌아오면 그 주소를 웹에 넘긴다.
// 웹은 그 code로 /auth/callback을 열어 세션을 만든다(apps/web/lib/native/auth.ts).

/** Capacitor 화면에 앱 전용 플러그인을 등록한다(SceneDelegate가 이 화면을 띄운다). 위젯·별점·알림 설정 열기는 NativeWidget.swift */
class MainViewController: CAPBridgeViewController {
    /** 웹 첫 화면이 뜰 때까지 덮는 로딩 화면(LaunchCover.swift, 로딩 화면 F 2026-12-03) */
    private var cover: LaunchCoverView?
    private var loadingObservation: NSKeyValueObservation?

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AuthSessionPlugin())
        bridge?.registerPluginInstance(MaengoWidgetPlugin())
        bridge?.registerPluginInstance(MaengoReviewPlugin())
        bridge?.registerPluginInstance(MaengoSettingsPlugin())
        bridge?.registerPluginInstance(LaunchCoverPlugin())
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        // 로딩 화면: 실행 그림에 이어 바로 덮는다. 웹이 첫 화면을 붙이면 LaunchCover.hide()로 걷고,
        // 웹이 부르지 않아도(예전 웹) 페이지를 다 불러오고 1.5초 뒤, 아무리 늦어도 12초에 걷는다
        let c = LaunchCoverView(frame: view.bounds)
        c.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(c)
        cover = c
        var wasLoading = false
        // 첫 페이지는 super.viewDidLoad에서 이미 불러오기 시작했을 수 있어 지금 값(.initial)부터 본다
        loadingObservation = webView?.observe(\.isLoading, options: [.initial, .new]) { [weak self] web, _ in
            if web.isLoading {
                wasLoading = true
            } else if wasLoading {
                DispatchQueue.main.async { self?.hideLaunchCover(after: 1.5) }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) { [weak self] in self?.hideLaunchCover(after: 0) }
    }

    /** 로딩 화면을 걷는다(delay초 뒤). 이미 걷혔으면 아무것도 안 한다 */
    func hideLaunchCover(after delay: TimeInterval) {
        guard let c = cover else { return }
        if delay > 0 {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.hideLaunchCover(after: 0) }
            return
        }
        cover = nil
        loadingObservation = nil
        c.hide()
    }
}

@objc(AuthSessionPlugin)
public class AuthSessionPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "AuthSessionPlugin"
    public let jsName = "AuthSession"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise)
    ]
    /** 진행 중인 세션(끝날 때까지 붙잡아 둔다) */
    private var session: ASWebAuthenticationSession?

    /** start({ url, scheme }) → { url: 돌아온 주소 }. 사용자가 닫으면 'canceled'로 거절한다 */
    @objc func start(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw), let scheme = call.getString("scheme") else {
            call.reject("bad_request")
            return
        }
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] callback, error in
                self?.session = nil
                if let callback {
                    call.resolve(["url": callback.absoluteString])
                } else if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                    call.reject("canceled", "canceled")
                } else {
                    call.reject(error?.localizedDescription ?? "failed", "failed")
                }
            }
            session.presentationContextProvider = self
            // 사파리 로그인 상태를 같이 써서 다음 로그인이 빠르다
            session.prefersEphemeralWebBrowserSession = false
            self.session = session
            if !session.start() {
                self.session = nil
                call.reject("failed", "failed")
            }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}

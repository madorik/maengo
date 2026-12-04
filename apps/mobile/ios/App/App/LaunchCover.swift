import Capacitor
import UIKit

/**
 * 로딩 화면 F(2026-12-03 사용자, 시안 캔버스 '맹고 로딩 화면 시안' 마지막 안). 실행 그림(LaunchScreen.storyboard의 Splash: 남색 바탕 + 가운데 다 솟은 표시 +
 * 이름·대표 문구)이 걷히면 같은 자리에서 이어받아 웹 첫 화면이 뜰 때까지 덮는다(MainViewController, NativeAuth.swift). 실행 그림과 같은 모습이 되게
 * 주기의 0.8초 지점(다 솟아 쉬는 때)부터 시작한다. 자리는 보이는 무리(잎 끝 ~ 문구 끝)의 가운데가 화면 높이 48%(시안).
 * 2026-12-04 사용자 '맹고 아이콘이랑 설명글이 너무 밑에 있어': 예전엔 표시를 정가운데에 두고 글을 그 아래 붙여 무리가 아래로 처졌다.
 * - 소리 막대 망고: 지금처럼 막대 다섯 개가 0.06초씩 차례로 가운데에서 솟아(0.45초, 살짝 넘쳤다 제자리) 잎이 내려앉고,
 *   1.2초 쉬었다가 짧게 가라앉고 다시 솟기를 2초마다 되풀이한다(사용자 '한 번 파동 멈췄다가 다시', '아이콘 모션은 지금처럼').
 * - 아래 '맹고'와 대표 문구 두 줄은 그림(Assets LaunchText, scripts/render-assets.mjs).
 * 배치는 852pt 높이 화면 기준이고 실행 그림(화면을 꽉 채우게 늘린 2732 그림)처럼 화면 높이에 맞춰 늘리고 줄인다(render-assets.mjs LAUNCH, 안드로이드 LaunchCoverView.java와 같은 숫자).
 * 움직임 줄이기를 켠 기기는 다 솟은 모습으로 멈춰 둔다.
 */
final class LaunchCoverView: UIView {
    // 852pt 높이 기준 배치(pt)
    private static let refH: CGFloat = 852
    /** 표시 크기: 안드로이드 시스템 아이콘 안 표시와 같은 186.24(104칸 × 0.96 × 97/52) */
    private static let stage: CGFloat = 186.24
    private static let gap: CGFloat = 39
    private static let textW: CGFloat = 280
    private static let textH: CGFloat = 113
    /** 표시 그림은 120칸 좌표의 (8, 9)부터 104칸을 stage에 맞춘다 */
    private static let viewX: CGFloat = 8
    private static let viewY: CGFloat = 9
    private static let viewSize: CGFloat = 104
    /** 보이는 무리(잎 끝 16.2 ~ 문구 끝 stage + gap + textH)의 가운데가 표시 위끝에서 떨어진 거리, 그 가운데를 둘 화면 높이 비율 */
    private static let groupMid: CGFloat = 177.2
    private static let groupY: CGFloat = 0.48
    /** 막대 x, y, 높이(앱 아이콘과 같은 120칸 좌표, 폭 10·둥근 모서리 5) */
    private static let bars: [(CGFloat, CGFloat, CGFloat)] = [(25, 58.5, 28), (40, 44.5, 54), (55, 37.5, 66), (70, 42.5, 56), (85, 56.5, 30)]

    private var barLayers: [CAShapeLayer] = []
    private let leafLayer = CAShapeLayer()
    private let textView = UIImageView(image: UIImage(named: "LaunchText"))
    private var started = false
    private var hiding = false

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = UIColor(red: 0x1B / 255, green: 0x1F / 255, blue: 0x3B / 255, alpha: 1)
        accessibilityElementsHidden = true
        let orange = UIColor(red: 1, green: 0xAA / 255, blue: 0, alpha: 1).cgColor
        for _ in Self.bars {
            let l = CAShapeLayer()
            l.fillColor = orange
            layer.addSublayer(l)
            barLayers.append(l)
        }
        leafLayer.fillColor = UIColor(red: 1, green: 0xD2 / 255, blue: 0x7A / 255, alpha: 1).cgColor
        layer.addSublayer(leafLayer)
        textView.contentMode = .scaleToFill
        addSubview(textView)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let w = bounds.width
        let h = bounds.height
        guard h > 0 else { return }
        let u = h / Self.refH
        let stage = Self.stage * u
        let top = h * Self.groupY - Self.groupMid * u
        let left = (w - stage) / 2
        let s = stage / Self.viewSize
        let at = { (x: CGFloat, y: CGFloat) in CGPoint(x: left + (x - Self.viewX) * s, y: top + (y - Self.viewY) * s) }

        CATransaction.begin()
        CATransaction.setDisableActions(true)
        for (l, b) in zip(barLayers, Self.bars) {
            l.bounds = CGRect(x: 0, y: 0, width: 10 * s, height: b.2 * s)
            l.position = at(b.0 + 5, b.1 + b.2 / 2)
            l.path = UIBezierPath(roundedRect: l.bounds, cornerRadius: 5 * s).cgPath
        }
        // 잎: 줄기(64, 32.5)를 축으로 돈다
        leafLayer.bounds = CGRect(x: 0, y: 0, width: 120 * s, height: 120 * s)
        leafLayer.anchorPoint = CGPoint(x: 64.0 / 120, y: 32.5 / 120)
        leafLayer.position = at(64, 32.5)
        let leaf = UIBezierPath()
        leaf.move(to: CGPoint(x: 64, y: 32.5))
        leaf.addCurve(to: CGPoint(x: 90, y: 18.5), controlPoint1: CGPoint(x: 67, y: 21.5), controlPoint2: CGPoint(x: 78, y: 16.5))
        leaf.addCurve(to: CGPoint(x: 64, y: 32.5), controlPoint1: CGPoint(x: 87, y: 29.5), controlPoint2: CGPoint(x: 76, y: 34.5))
        leaf.close()
        leaf.apply(CGAffineTransform(scaleX: s, y: s))
        leafLayer.path = leaf.cgPath
        CATransaction.commit()

        textView.frame = CGRect(x: (w - Self.textW * u) / 2, y: top + (Self.stage + Self.gap) * u, width: Self.textW * u, height: Self.textH * u)
        if !started {
            started = true
            startMotion(scale: s)
        }
    }

    /** 2초 주기: 막대 0→1.12(0.3초)→1(0.15초), 1.7초까지 그대로, 1.94초까지 가라앉아 0. 잎은 0.25초 늦게 0.5초에 내려앉고 같이 떠오른다 */
    private func startMotion(scale s: CGFloat) {
        guard !UIAccessibility.isReduceMotionEnabled else { return }
        // 0.8초 전에 시작한 것처럼(실행 그림의 다 솟은 모습에서 이어받는다)
        let now = CACurrentMediaTime() - 0.8
        let rise = CAMediaTimingFunction(controlPoints: 0.2, 0.8, 0.3, 1)
        let inOut = CAMediaTimingFunction(name: .easeInEaseOut)
        let easeIn = CAMediaTimingFunction(controlPoints: 0.42, 0, 1, 1)
        let easeOut = CAMediaTimingFunction(controlPoints: 0, 0, 0.58, 1)
        let linear = CAMediaTimingFunction(name: .linear)
        for (i, l) in barLayers.enumerated() {
            let a = CAKeyframeAnimation(keyPath: "transform.scale.y")
            a.values = [0, 1.12, 1, 1, 0, 0]
            a.keyTimes = [0, 0.15, 0.225, 0.85, 0.97, 1]
            a.timingFunctions = [rise, inOut, linear, easeIn, linear]
            a.duration = 2
            a.repeatCount = .infinity
            a.beginTime = now + Double(i) * 0.06
            // 차례가 오기 전엔 첫 값(0)으로
            a.fillMode = .backwards
            a.isRemovedOnCompletion = false
            l.add(a, forKey: "rise")
        }
        // 오른쪽 위로 기울어진 채 투명 → 제자리(CSS translate(6, -8) rotate(-14deg)와 같은 순서: 돌린 뒤 옮긴다)
        let off = CATransform3DRotate(CATransform3DMakeTranslation(6 * s, -8 * s, 0), -14 * .pi / 180, 0, 0, 1)
        let move = CAKeyframeAnimation(keyPath: "transform")
        move.values = [off, CATransform3DIdentity, CATransform3DIdentity, off, off].map { NSValue(caTransform3D: $0) }
        let fade = CAKeyframeAnimation(keyPath: "opacity")
        fade.values = [0, 1, 1, 0, 0]
        for k in [move, fade] {
            k.keyTimes = [0, 0.25, 0.85, 0.97, 1]
            k.timingFunctions = [easeOut, linear, easeIn, linear]
        }
        let leaf = CAAnimationGroup()
        leaf.animations = [move, fade]
        leaf.duration = 2
        leaf.repeatCount = .infinity
        leaf.beginTime = now + 0.25
        leaf.fillMode = .backwards
        leaf.isRemovedOnCompletion = false
        leafLayer.add(leaf, forKey: "land")
    }

    /** 0.2초 동안 흐려지며 걷힌다(여러 번 불러도 한 번) */
    func hide() {
        guard !hiding else { return }
        hiding = true
        UIView.animate(withDuration: 0.2, animations: { self.alpha = 0 }, completion: { _ in self.removeFromSuperview() })
    }
}

/** 로딩 화면을 걷는다. 웹이 첫 화면을 붙였을 때 부른다(apps/web/lib/native/shell.ts LaunchCover.hide()) */
@objc(LaunchCoverPlugin)
public class LaunchCoverPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LaunchCoverPlugin"
    public let jsName = "LaunchCover"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise)
    ]

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            (self.bridge?.viewController as? MainViewController)?.hideLaunchCover(after: 0)
        }
        call.resolve()
    }
}

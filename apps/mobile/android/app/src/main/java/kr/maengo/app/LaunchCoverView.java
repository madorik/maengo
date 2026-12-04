package kr.maengo.app;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.PathInterpolator;

/**
 * 로딩 화면 F(2026-12-03 사용자, 시안 캔버스 '맹고 로딩 화면 시안' 마지막 안). 앱이 켜지는 동안은 시스템 로딩 화면이 가운데 막대를 한 번 솟게 하고
 * (values-v31/styles.xml splash_icon_anim), 앱이 뜨면 이 화면이 같은 자리·같은 크기(창 정가운데, 186dp)로 이어받아 웹 첫 화면이 뜰 때까지 덮는다.
 * 시스템 아이콘이 다 솟은 모습에서 이어받도록 주기의 0.8초 지점(다 솟아 쉬는 때)부터 시작한다.
 * - 소리 막대 망고: 지금처럼 막대 다섯 개가 60ms씩 차례로 가운데에서 솟아(0.45초, 살짝 넘쳤다 제자리) 잎이 내려앉고,
 *   1.2초 쉬었다가 짧게 가라앉고 다시 솟기를 2초마다 되풀이한다(사용자 '한 번 파동 멈췄다가 다시', '아이콘 모션은 지금처럼').
 * - 아래 '맹고'와 대표 문구 두 줄은 그림(drawable-nodpi/launch_text.png, scripts/render-assets.mjs).
 * 크기는 dp(시스템 아이콘 288dp 안 마스크 원에 맞춘 표시 = 104칸이 186.24dp). iOS LaunchCover.swift·render-assets.mjs LAUNCH와 같은 숫자.
 * 자리(2026-12-04 사용자 '맹고 아이콘이랑 설명글이 너무 밑에 있어'): 표시를 정가운데에 두고 글을 그 아래 붙였더니 무리 전체가 아래로 처졌다.
 * 시안처럼 보이는 무리(잎 끝 ~ 문구 끝)의 가운데를 창 높이 48%에 둔다. 안드로이드 12+는 시스템이 표시를 정가운데에만 그려서,
 * 이어받은 뒤 표시가 0.5초 동안 위로 미끄러져 올라가고 글이 따라 나타난다(11 이하는 시스템 표시가 없어 처음부터 그 자리).
 * 움직임을 끈 기기(개발자 옵션 애니메이션 배율 0)는 다 솟은 모습으로 멈춰 둔다.
 */
public class LaunchCoverView extends View {

    // 배치(dp). STAGE = 104칸 × 0.96(300칸 = 288dp) × 97/52(시스템 아이콘에서 표시를 키운 배율, render-assets.mjs SPLASH_MARK)
    private static final float STAGE = 186.24f;
    private static final float GAP = 39f;
    private static final float TEXT_W = 280f;
    private static final float TEXT_H = 113f;
    /** 표시 그림은 120칸 좌표의 (8, 9)부터 104칸을 STAGE에 맞춘다 */
    private static final float VIEW_X = 8f;
    private static final float VIEW_Y = 9f;
    private static final float VIEW_SIZE = 104f;

    /** 막대 x, y, 높이(앱 아이콘과 같은 120칸 좌표, 폭 10·둥근 모서리 5) */
    private static final float[][] BARS = { { 25, 58.5f, 28 }, { 40, 44.5f, 54 }, { 55, 37.5f, 66 }, { 70, 42.5f, 56 }, { 85, 56.5f, 30 } };
    private static final long CYCLE = 2000;
    private static final long BAR_STEP = 60;
    private static final long LEAF_DELAY = 250;
    /** 처음 그릴 때 주기의 이 지점(ms)부터: 막대·잎이 다 솟아 쉬는 때(시스템 아이콘이 끝난 모습) */
    private static final long START_AT = 800;
    /** 보이는 무리(잎 끝 16.2dp ~ 문구 끝 STAGE + GAP + TEXT_H)의 가운데가 표시 위끝에서 떨어진 거리(dp) */
    private static final float GROUP_MID = 177.2f;
    /** 무리 가운데를 둘 창 높이 비율(시안 48%) */
    private static final float GROUP_Y = 0.48f;
    /** 시스템 표시(정가운데)에서 이어받은 뒤 올라가기 시작할 때·걸리는 때(ms) */
    private static final long LIFT_DELAY = 120;
    private static final long LIFT_MS = 520;

    private static final PathInterpolator RISE = new PathInterpolator(0.2f, 0.8f, 0.3f, 1f);
    private static final PathInterpolator EASE_IN_OUT = new PathInterpolator(0.42f, 0f, 0.58f, 1f);
    private static final PathInterpolator EASE_IN = new PathInterpolator(0.42f, 0f, 1f, 1f);
    private static final PathInterpolator EASE_OUT = new PathInterpolator(0f, 0f, 0.58f, 1f);
    private static final PathInterpolator GLIDE = new PathInterpolator(0.22f, 1f, 0.36f, 1f);

    private final Paint barPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint leafPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Path leaf = new Path();
    private final RectF rect = new RectF();
    private final Bitmap text;
    private final boolean animate;
    private final int[] loc = new int[2];
    private long start = 0;
    /** 위로 올라가기 시작하는 때(처음 그릴 때 정한다) */
    private long liftAt = 0;
    /** 안드로이드 12+만 시스템 표시(정가운데)에서 이어받아 올라간다 */
    private final boolean lift = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S;
    private boolean hiding = false;

    public LaunchCoverView(Context context) {
        super(context);
        setBackgroundColor(0xFF1B1F3B);
        barPaint.setColor(0xFFFFAA00);
        leafPaint.setColor(0xFFFFD27A);
        leaf.moveTo(64f, 32.5f);
        leaf.cubicTo(67f, 21.5f, 78f, 16.5f, 90f, 18.5f);
        leaf.cubicTo(87f, 29.5f, 76f, 34.5f, 64f, 32.5f);
        leaf.close();
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inScaled = false;
        text = BitmapFactory.decodeResource(getResources(), R.drawable.launch_text, o);
        animate = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ValueAnimator.areAnimatorsEnabled();
        // 아래 웹뷰로 손길이 가지 않게
        setClickable(true);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float u = getResources().getDisplayMetrics().density;
        // 창(시스템 로딩 화면과 같은 바탕) 가로 가운데. 세로는 정가운데(시스템 표시 자리)에서 무리 가운데가 48%인 자리로 올라간다
        View root = getRootView();
        getLocationInWindow(loc);
        float cx = root.getWidth() / 2f - loc[0];
        float stage = STAGE * u;
        float from = root.getHeight() / 2f - stage / 2f - loc[1];
        float to = root.getHeight() * GROUP_Y - GROUP_MID * u - loc[1];
        long now = SystemClock.uptimeMillis();
        if (start == 0) {
            start = now - START_AT;
            liftAt = now + LIFT_DELAY;
        }
        long t = animate ? now - start : -1;
        float rise = !animate || !lift ? 1f : GLIDE.getInterpolation(Math.max(0f, Math.min(1f, (now - liftAt) / (float) LIFT_MS)));
        float top = from + (to - from) * rise;
        float left = cx - stage / 2f;

        canvas.save();
        canvas.translate(left, top);
        float s = stage / VIEW_SIZE;
        canvas.scale(s, s);
        canvas.translate(-VIEW_X, -VIEW_Y);
        for (int i = 0; i < BARS.length; i++) {
            float k = t < 0 ? 1f : barScale(t - i * BAR_STEP);
            if (k <= 0.001f) continue;
            float x = BARS[i][0];
            float by = BARS[i][1] + BARS[i][2] / 2f;
            float half = BARS[i][2] * k / 2f;
            rect.set(x, by - half, x + 10f, by + half);
            float r = Math.min(5f, half);
            canvas.drawRoundRect(rect, 5f, r, barPaint);
        }
        // 잎: 줄기(64, 32.5)를 축으로 오른쪽 위에서 기울어진 채 내려앉는다
        float p = t < 0 ? 1f : leafIn(t - LEAF_DELAY);
        if (p > 0.001f) {
            canvas.save();
            canvas.translate(6f * (1f - p), -8f * (1f - p));
            canvas.rotate(-14f * (1f - p), 64f, 32.5f);
            leafPaint.setAlpha(Math.round(255 * p));
            canvas.drawPath(leaf, leafPaint);
            canvas.restore();
        }
        canvas.restore();

        // 글은 표시를 따라 올라가며 나타난다(올라가기 30% 지점부터)
        if (text != null) {
            float shown = Math.max(0f, Math.min(1f, (rise - 0.3f) / 0.7f));
            if (shown > 0.001f) {
                textPaint.setAlpha(Math.round(255 * shown));
                rect.set(cx - TEXT_W * u / 2f, top + stage + GAP * u, cx + TEXT_W * u / 2f, top + stage + (GAP + TEXT_H) * u);
                canvas.drawBitmap(text, null, rect, textPaint);
            }
        }
        if (animate && !hiding) postInvalidateOnAnimation();
    }

    /** 막대 높이 배율: 0→1.12(0.3초)→1(0.15초) 솟고, 1.7초까지 그대로, 1.94초까지 가라앉아 0. 차례가 오기 전엔 0 */
    private static float barScale(long ms) {
        if (ms < 0) return 0f;
        float q = (ms % CYCLE) / (float) CYCLE;
        if (q < 0.15f) return 1.12f * RISE.getInterpolation(q / 0.15f);
        if (q < 0.225f) return 1.12f - 0.12f * EASE_IN_OUT.getInterpolation((q - 0.15f) / 0.075f);
        if (q < 0.85f) return 1f;
        if (q < 0.97f) return 1f - EASE_IN.getInterpolation((q - 0.85f) / 0.12f);
        return 0f;
    }

    /** 잎이 내려앉은 정도(0 = 오른쪽 위 기울어진 채 투명, 1 = 제자리): 0.5초에 내려앉고 1.7초부터 다시 떠오른다 */
    private static float leafIn(long ms) {
        if (ms < 0) return 0f;
        float q = (ms % CYCLE) / (float) CYCLE;
        if (q < 0.25f) return EASE_OUT.getInterpolation(q / 0.25f);
        if (q < 0.85f) return 1f;
        if (q < 0.97f) return 1f - EASE_IN.getInterpolation((q - 0.85f) / 0.12f);
        return 0f;
    }

    /** 0.2초 동안 흐려지며 걷힌다(여러 번 불러도 한 번) */
    public void hide() {
        if (hiding) return;
        hiding = true;
        animate()
            .alpha(0f)
            .setDuration(200)
            .withEndAction(() -> {
                ViewGroup parent = (ViewGroup) getParent();
                if (parent != null) parent.removeView(this);
                if (text != null) text.recycle();
            })
            .start();
    }
}

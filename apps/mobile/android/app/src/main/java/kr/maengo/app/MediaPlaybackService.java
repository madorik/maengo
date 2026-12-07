package kr.maengo.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.LruCache;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import android.util.Log;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 듣는 동안 띄우는 포그라운드 서비스(미디어 재생). 안드로이드는 다른 앱으로 간 앱을 얼려서 웹뷰 소리도 멈추는데,
 * 이 서비스가 떠 있으면 얼리지 않는다. 멈추면 포그라운드에서 내리고 알림만 남겨(밀어서 지울 수 있게) 다시 재생할 수 있게 한다.
 * 알림의 버튼·잠금 화면·이어폰 버튼은 MaengoMediaPlugin.dispatch로 웹 플레이어에 넘긴다.
 */
public class MediaPlaybackService extends Service {

    private static final String TAG = "MaengoMedia";
    /** 설정 > 알림에 '듣기'로 보이는 채널. 소리·진동 없음 */
    private static final String CHANNEL_ID = "listen";
    private static final int NOTIFICATION_ID = 7;

    /** 웹 플레이어가 넘기는 지금 상태 */
    static final class State {

        final String title;
        final String artist;
        final String album;
        final boolean playing;
        final long positionMs;
        final long durationMs;
        final float rate;
        /** 바탕 그림 주소(앵커 사진·지금 듣는 소식 사진). 없으면 앱 아이콘 */
        @Nullable
        final String artwork;

        State(String title, String artist, String album, boolean playing, long positionMs, long durationMs, float rate, @Nullable String artwork) {
            this.title = title;
            this.artist = artist;
            this.album = album;
            this.playing = playing;
            this.positionMs = positionMs;
            this.durationMs = durationMs;
            this.rate = rate;
            this.artwork = artwork;
        }
    }

    /** 받아 둔 바탕 그림(카드용 full, 알림 작은 그림용 icon). 소식을 오가도 다시 받지 않게 몇 장 둔다 */
    private static final class Art {

        final Bitmap full;
        final Bitmap icon;

        Art(Bitmap full, Bitmap icon) {
            this.full = full;
            this.icon = icon;
        }
    }

    private static final LruCache<String, Art> ART_CACHE = new LruCache<>(6);
    /** 받지 못한 주소(다시 그릴 때마다 또 받지 않게) */
    private static final Set<String> ART_FAILED = new HashSet<>();
    private static final ExecutorService ART_LOADER = Executors.newSingleThreadExecutor();
    /** 카드 바탕 너비(가로 카드라 4:3보다 긴 사진은 가운데를 자른다). 크면 잠금 화면에 넘길 때 무거워진다 */
    private static final int ART_WIDTH = 720;
    private static final int ICON_SIZE = 256;
    private static final int ART_MAX_BYTES = 6 * 1024 * 1024;

    @Nullable
    private static MediaPlaybackService running;

    @Nullable
    private static State pending;

    private MediaSessionCompat session;

    @Nullable
    private State state;

    private boolean foreground;

    /** 앱 아이콘(바탕 그림이 없거나 못 받았을 때) */
    @Nullable
    private Bitmap art;

    /** 마지막으로 보인 바탕 그림: 다음 소식 그림을 받는 동안 앱 아이콘으로 깜빡이지 않게 그대로 둔다 */
    @Nullable
    private Art shown;

    /** 지금 받는 중인 주소 */
    @Nullable
    private String loading;

    private final Handler main = new Handler(Looper.getMainLooper());

    /** 상태를 반영한다. 서비스가 없을 때는 재생을 시작할 때만 띄운다(멈춘 채로 새로 띄우지 않는다) */
    static void apply(Context context, State s) {
        if (running != null) {
            running.render(s);
            return;
        }
        if (!s.playing) return;
        pending = s;
        ContextCompat.startForegroundService(context, new Intent(context, MediaPlaybackService.class));
    }

    /** 듣기를 끝냈거나 화면이 없어졌을 때: 알림까지 지운다(서비스가 먼저 내려갔어도 남은 알림은 지운다) */
    static void shutdown(Context context) {
        pending = null;
        if (running != null) running.finish();
        else context.getSystemService(NotificationManager.class).cancel(NOTIFICATION_ID);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "듣기", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("듣는 동안 재생을 멈추거나 다음 소식으로 넘길 수 있어요");
        channel.setShowBadge(false);
        nm.createNotificationChannel(channel);

        session = new MediaSessionCompat(this, TAG);
        session.setCallback(
            new MediaSessionCompat.Callback() {
                @Override
                public void onPlay() {
                    MaengoMediaPlugin.dispatch("play", null);
                }

                @Override
                public void onPause() {
                    MaengoMediaPlugin.dispatch("pause", null);
                }

                @Override
                public void onStop() {
                    MaengoMediaPlugin.dispatch("pause", null);
                }

                @Override
                public void onSkipToNext() {
                    MaengoMediaPlugin.dispatch("nexttrack", null);
                }

                @Override
                public void onSkipToPrevious() {
                    MaengoMediaPlugin.dispatch("previoustrack", null);
                }

                @Override
                public void onFastForward() {
                    MaengoMediaPlugin.dispatch("seekforward", null);
                }

                @Override
                public void onRewind() {
                    MaengoMediaPlugin.dispatch("seekbackward", null);
                }

                @Override
                public void onSeekTo(long pos) {
                    MaengoMediaPlugin.dispatch("seekto", pos / 1000.0);
                }
            }
        );
        session.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // startForegroundService로 띄웠으면 몇 초 안에 startForeground를 불러야 한다
        State s = pending != null ? pending : state;
        pending = null;
        if (s == null) s = new State("", "맹고", "", true, 0, 0, 1f, null);
        render(s);
        return START_NOT_STICKY;
    }

    private void render(State s) {
        state = s;
        Art a = artFor(s);
        session.setMetadata(
            new MediaMetadataCompat.Builder()
                .putString(MediaMetadataCompat.METADATA_KEY_TITLE, s.title)
                .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, s.artist)
                .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, s.album)
                .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, s.durationMs > 0 ? s.durationMs : -1)
                .putBitmap(MediaMetadataCompat.METADATA_KEY_ART, a != null ? a.full : art())
                .build()
        );
        session.setPlaybackState(
            new PlaybackStateCompat.Builder()
                .setActions(
                    PlaybackStateCompat.ACTION_PLAY |
                    PlaybackStateCompat.ACTION_PAUSE |
                    PlaybackStateCompat.ACTION_PLAY_PAUSE |
                    PlaybackStateCompat.ACTION_SKIP_TO_NEXT |
                    PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS |
                    PlaybackStateCompat.ACTION_SEEK_TO |
                    PlaybackStateCompat.ACTION_FAST_FORWARD |
                    PlaybackStateCompat.ACTION_REWIND
                )
                .setState(s.playing ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED, s.positionMs, s.playing ? s.rate : 0f)
                .build()
        );

        Notification notification = buildNotification(s, a != null ? a.icon : art());
        if (s.playing) {
            try {
                ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                foreground = true;
                return;
            } catch (Exception e) {
                // 백그라운드에서 다시 재생할 때 시스템이 막으면(안드로이드 12+) 알림만 고친다
                Log.w(TAG, "startForeground", e);
            }
        } else if (foreground) {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_DETACH);
            foreground = false;
        }
        try {
            getSystemService(NotificationManager.class).notify(NOTIFICATION_ID, notification);
        } catch (SecurityException e) {
            // 알림 권한이 없으면 알림 없이 둔다
        }
    }

    private Notification buildNotification(State s, Bitmap largeIcon) {
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent content = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_maengo)
            .setColor(ContextCompat.getColor(this, R.color.maengo_mango))
            .setLargeIcon(largeIcon)
            .setContentTitle(s.title)
            .setContentText(s.album)
            .setContentIntent(content)
            .setDeleteIntent(MediaActionReceiver.intent(this, MediaActionReceiver.DISMISS))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setOngoing(s.playing)
            .addAction(android.R.drawable.ic_media_previous, "이전", MediaActionReceiver.intent(this, "previoustrack"))
            .addAction(
                s.playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                s.playing ? "일시정지" : "재생",
                MediaActionReceiver.intent(this, s.playing ? "pause" : "play")
            )
            .addAction(android.R.drawable.ic_media_next, "다음", MediaActionReceiver.intent(this, "nexttrack"))
            .setStyle(new androidx.media.app.NotificationCompat.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
            .build();
    }

    /**
     * 이 상태의 바탕 그림. 받아 둔 게 있으면 그것, 없으면 받기 시작하고 그동안은 앞 그림(없으면 앱 아이콘, null).
     * 2026-12-07 사용자 '앱 플레이어에 나오는 백그라운드도 바꿀 수 있어?' → 앵커 브리핑은 앵커 사진, 오늘 소식은 지금 듣는 소식 사진(apps/web/lib/native/media.ts)
     */
    @Nullable
    private Art artFor(State s) {
        String url = s.artwork;
        if (url == null || url.isEmpty() || ART_FAILED.contains(url)) {
            shown = null;
            return null;
        }
        Art hit = ART_CACHE.get(url);
        if (hit != null) {
            shown = hit;
            return hit;
        }
        load(url);
        return shown;
    }

    private void load(String url) {
        if (url.equals(loading)) return;
        loading = url;
        ART_LOADER.execute(() -> {
            Art a = fetch(url);
            main.post(() -> {
                if (url.equals(loading)) loading = null;
                if (a == null) {
                    if (ART_FAILED.size() > 50) ART_FAILED.clear();
                    ART_FAILED.add(url);
                } else ART_CACHE.put(url, a);
                // 아직 그 그림을 띄울 차례면 다시 그린다(못 받았으면 앱 아이콘으로)
                if (running == this && state != null && url.equals(state.artwork)) render(state);
            });
        });
    }

    /** 그림을 받아 카드 너비로 줄인다(가로 4:3보다 길면 가운데를 자른다). 실패하면 null */
    @Nullable
    private static Art fetch(String url) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(8000);
            c.setInstanceFollowRedirects(true);
            c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) Maengo");
            if (c.getResponseCode() / 100 != 2) return null;
            byte[] bytes;
            try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[16 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > ART_MAX_BYTES) return null;
                }
                bytes = out.toByteArray();
            }
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = 1;
            while (bounds.outWidth / (opts.inSampleSize * 2) >= ART_WIDTH) opts.inSampleSize *= 2;
            Bitmap b = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
            if (b == null) return null;
            // 세로로 긴 사진은 가운데를 4:3으로(카드가 가로라 어차피 잘린다)
            int maxH = b.getWidth() * 3 / 4;
            if (b.getHeight() > maxH) b = Bitmap.createBitmap(b, 0, (b.getHeight() - maxH) / 2, b.getWidth(), maxH);
            if (b.getWidth() > ART_WIDTH) b = Bitmap.createScaledBitmap(b, ART_WIDTH, Math.max(1, b.getHeight() * ART_WIDTH / b.getWidth()), true);
            int side = Math.min(b.getWidth(), b.getHeight());
            // 알림 작은 그림은 정사각: 가로 그림은 오른쪽(앵커가 서 있는 쪽)을, 아니면 가운데를
            int x = b.getWidth() > b.getHeight() * 2 ? b.getWidth() - side : (b.getWidth() - side) / 2;
            Bitmap icon = Bitmap.createScaledBitmap(Bitmap.createBitmap(b, x, (b.getHeight() - side) / 2, side, side), ICON_SIZE, ICON_SIZE, true);
            return new Art(b, icon);
        } catch (Exception | OutOfMemoryError e) {
            Log.w(TAG, "artwork " + url, e);
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** 알림·잠금 화면에 보일 앱 아이콘(적응형 아이콘이라 그려서 만든다) */
    private Bitmap art() {
        if (art != null) return art;
        Drawable d = ContextCompat.getDrawable(this, R.mipmap.ic_launcher);
        int size = 256;
        art = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        if (d != null) {
            Canvas canvas = new Canvas(art);
            d.setBounds(0, 0, size, size);
            d.draw(canvas);
        }
        return art;
    }

    private void finish() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        getSystemService(NotificationManager.class).cancel(NOTIFICATION_ID);
        foreground = false;
        stopSelf();
    }

    @Override
    public void onDestroy() {
        if (running == this) running = null;
        session.setActive(false);
        session.release();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

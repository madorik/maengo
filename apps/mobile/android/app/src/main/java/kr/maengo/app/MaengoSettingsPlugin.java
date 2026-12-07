package kr.maengo.app;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 휴대폰의 맹고 알림 설정 화면을 연다(앱 1.4.4부터, 2026-12-07 점검: 알림 권한을 거절한 휴대폰은 앱이 다시 물을 수 없어
 * 계정 알림은 켜짐인데 한 건도 못 받았다). 언제 여는지는 웹이 정한다(apps/web/lib/native/push.ts registerApp).
 * 앱 알림 설정(안드로이드 8+)이 없으면 앱 정보 화면으로
 */
@CapacitorPlugin(name = "MaengoSettings")
public class MaengoSettingsPlugin extends Plugin {

    @PluginMethod
    public void openNotifications(PluginCall call) {
        Context ctx = getContext();
        String pkg = ctx.getPackageName();
        Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null));
        Intent intent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg)
            : details;
        try {
            ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            try {
                ctx.startActivity(details.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
            } catch (ActivityNotFoundException again) {
                call.reject("설정 화면을 열지 못했어요");
            }
        }
    }
}

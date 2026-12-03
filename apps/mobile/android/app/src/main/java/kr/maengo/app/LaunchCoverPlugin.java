package kr.maengo.app;

import android.app.Activity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 로딩 화면(LaunchCoverView)을 걷는다. 웹이 첫 화면을 붙였을 때 부른다(apps/web/lib/native/shell.ts LaunchCover.hide()).
 * 웹이 부르지 않아도 MainActivity가 페이지를 다 불러온 뒤·최대 12초에 걷는다
 */
@CapacitorPlugin(name = "LaunchCover")
public class LaunchCoverPlugin extends Plugin {

    @PluginMethod
    public void hide(PluginCall call) {
        Activity a = getActivity();
        if (a instanceof MainActivity) a.runOnUiThread(() -> ((MainActivity) a).hideLaunchCover(0));
        call.resolve();
    }
}

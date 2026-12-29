package rd.sheepskin.sandboxmusic;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** F-Droid build: preserve the bridge contract without implementing Google Cast. */
@CapacitorPlugin(name = "NativeCast")
public class NativeCastPlugin extends Plugin {
    private static final String MESSAGE = "Google Cast is not included in this F-Droid build.";

    private void unavailable(PluginCall call) {
        JSObject result = new JSObject();
        result.put("ok", false);
        result.put("error", MESSAGE);
        result.put("code", "unsupported");
        call.resolve(result);
    }

    @PluginMethod public void initialize(PluginCall call) { unavailable(call); }
    @PluginMethod public void isAvailable(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", false);
        call.resolve(result);
    }
    @PluginMethod public void showDevicePicker(PluginCall call) { call.reject(MESSAGE); }
    @PluginMethod public void requestSession(PluginCall call) { unavailable(call); }
    @PluginMethod public void endSession(PluginCall call) { call.resolve(); }
    @PluginMethod public void syncPlayback(PluginCall call) { call.resolve(); }
}

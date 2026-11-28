package com.studyquiz.ai;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.List;

/**
 * Capacitor Bridge Plugin exposing native Android cross-app Floating Ball + MediaProjection
 * screen capture to the StudyQuiz AI React web layer.
 */
@CapacitorPlugin(
    name = "FloatingOverlay",
    permissions = {
        @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications")
    }
)
public class FloatingOverlayPlugin extends Plugin {
    private int pendingIntervalSec = 6;
    private int pendingIdleTimeoutSec = 5;
    private float pendingIdleOpacity = 0.10f;
    private boolean pendingAutoDetectChanges = true;
    private boolean pendingAutoScanEnabled = true;
    private String pendingOrbSize = "md";

    private final FloatingOverlayService.ServiceEventListener serviceListener =
        new FloatingOverlayService.ServiceEventListener() {
            @Override
            public void onFrameCaptured(
                String frameId,
                String base64Jpeg,
                boolean manual,
                long timestampMs,
                int capturedCount,
                int skippedCount
            ) {
                JSObject payload = new JSObject();
                payload.put("frameId", frameId);
                payload.put("base64", base64Jpeg);
                payload.put("mimeType", "image/jpeg");
                payload.put("manual", manual);
                payload.put("timestamp", timestampMs);
                payload.put("capturedCount", capturedCount);
                payload.put("skippedCount", skippedCount);
                notifyListeners("screenFrameCaptured", payload);
            }

            @Override
            public void onStateChanged(
                boolean running,
                boolean autoScanEnabled,
                int capturedCount,
                int skippedCount,
                @Nullable String reason
            ) {
                JSObject payload = new JSObject();
                payload.put("running", running);
                payload.put("autoScanEnabled", autoScanEnabled);
                payload.put("capturedCount", capturedCount);
                payload.put("skippedCount", skippedCount);
                payload.put("reason", reason != null ? reason : "");
                notifyListeners("overlayStateChanged", payload);
            }
        };

    @Override
    public void load() {
        super.load();
        FloatingOverlayService.setEventListener(serviceListener);
    }

    @Override
    protected void handleOnDestroy() {
        FloatingOverlayService.setEventListener(null);
        super.handleOnDestroy();
    }

    private boolean isOverlayGranted() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        return Settings.canDrawOverlays(getContext());
    }

    private boolean isNotificationGranted() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return true;
        }
        return ContextCompat.checkSelfPermission(
            getContext(),
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void checkPermissions(PluginCall call) {
        JSObject res = new JSObject();
        res.put("overlayGranted", isOverlayGranted());
        res.put("notificationGranted", isNotificationGranted());
        res.put("running", FloatingOverlayService.isRunning());
        res.put("autoScanEnabled", FloatingOverlayService.isAutoScanEnabled());
        res.put("capturedCount", FloatingOverlayService.getCapturedCount());
        res.put("skippedCount", FloatingOverlayService.getSkippedCount());
        res.put("pendingCount", FloatingOverlayService.countPendingFrames(getContext()));
        call.resolve(res);
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        if (isOverlayGranted()) {
            JSObject res = new JSObject();
            res.put("overlayGranted", true);
            call.resolve(res);
            return;
        }
        try {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:" + getContext().getPackageName())
            );
            startActivityForResult(call, intent, "onOverlayPermissionResult");
        } catch (Exception e) {
            call.reject("Could not open Android Overlay permission settings: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void onOverlayPermissionResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject res = new JSObject();
        res.put("overlayGranted", isOverlayGranted());
        call.resolve(res);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (isNotificationGranted()) {
            JSObject res = new JSObject();
            res.put("granted", true);
            call.resolve(res);
            return;
        }
        requestPermissionForAlias("notifications", call, "onNotificationPermissionResult");
    }

    @PermissionCallback
    private void onNotificationPermissionResult(PluginCall call) {
        if (call == null) return;
        JSObject res = new JSObject();
        res.put("granted", isNotificationGranted());
        call.resolve(res);
    }

    @PluginMethod
    public void startOverlaySession(PluginCall call) {
        if (!isOverlayGranted()) {
            call.reject("OVERLAY_PERMISSION_REQUIRED");
            return;
        }

        pendingIntervalSec = call.getInt("intervalSec", 6);
        pendingIdleTimeoutSec = call.getInt("idleTimeoutSec", 5);
        Double opacityObj = call.getDouble("idleOpacity", 0.10);
        pendingIdleOpacity = opacityObj != null ? opacityObj.floatValue() : 0.10f;
        pendingAutoDetectChanges = Boolean.TRUE.equals(call.getBoolean("autoDetectChangesOnly", true));
        pendingAutoScanEnabled = Boolean.TRUE.equals(call.getBoolean("autoScanEnabled", true));
        String sizeVal = call.getString("orbSize", "md");
        pendingOrbSize = sizeVal != null ? sizeVal : "md";

        MediaProjectionManager mpm =
            (MediaProjectionManager) getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        if (mpm == null) {
            call.reject("Screen capture service is unavailable on this Android device.");
            return;
        }

        try {
            Intent captureIntent = mpm.createScreenCaptureIntent();
            startActivityForResult(call, captureIntent, "onScreenCaptureResult");
        } catch (Exception e) {
            call.reject("Could not launch Android screen capture prompt: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void onScreenCaptureResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("Screen capture permission was cancelled.");
            return;
        }

        FloatingOverlayService.setEventListener(serviceListener);

        Intent svcIntent = new Intent(getContext(), FloatingOverlayService.class);
        svcIntent.setAction(FloatingOverlayService.ACTION_START);
        svcIntent.putExtra(FloatingOverlayService.EXTRA_RESULT_CODE, result.getResultCode());
        svcIntent.putExtra(FloatingOverlayService.EXTRA_RESULT_DATA, result.getData());
        svcIntent.putExtra(FloatingOverlayService.EXTRA_INTERVAL_SEC, pendingIntervalSec);
        svcIntent.putExtra(FloatingOverlayService.EXTRA_IDLE_TIMEOUT_SEC, pendingIdleTimeoutSec);
        svcIntent.putExtra(FloatingOverlayService.EXTRA_IDLE_OPACITY, pendingIdleOpacity);
        svcIntent.putExtra(FloatingOverlayService.EXTRA_AUTO_DETECT_CHANGES, pendingAutoDetectChanges);
        svcIntent.putExtra(FloatingOverlayService.EXTRA_AUTO_SCAN_ENABLED, pendingAutoScanEnabled);
        svcIntent.putExtra(FloatingOverlayService.EXTRA_ORB_SIZE, pendingOrbSize);

        try {
            ContextCompat.startForegroundService(getContext(), svcIntent);
            JSObject res = new JSObject();
            res.put("started", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to start Floating Overlay Service: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopOverlaySession(PluginCall call) {
        try {
            Intent svcIntent = new Intent(getContext(), FloatingOverlayService.class);
            svcIntent.setAction(FloatingOverlayService.ACTION_STOP);
            getContext().startService(svcIntent);
        } catch (Exception ignored) {
            try {
                getContext().stopService(new Intent(getContext(), FloatingOverlayService.class));
            } catch (Exception ignored2) {}
        }
        JSObject res = new JSObject();
        res.put("stopped", true);
        call.resolve(res);
    }

    @PluginMethod
    public void captureNow(PluginCall call) {
        if (!FloatingOverlayService.isRunning()) {
            call.reject("Floating Ball is not currently active.");
            return;
        }
        Intent svcIntent = new Intent(getContext(), FloatingOverlayService.class);
        svcIntent.setAction(FloatingOverlayService.ACTION_CAPTURE_NOW);
        getContext().startService(svcIntent);
        JSObject res = new JSObject();
        res.put("triggered", true);
        call.resolve(res);
    }

    @PluginMethod
    public void setAutoScan(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        if (FloatingOverlayService.isRunning()) {
            Intent svcIntent = new Intent(getContext(), FloatingOverlayService.class);
            svcIntent.setAction(FloatingOverlayService.ACTION_SET_AUTOSCAN);
            svcIntent.putExtra(FloatingOverlayService.EXTRA_AUTO_SCAN_ENABLED, enabled);
            getContext().startService(svcIntent);
        }
        JSObject res = new JSObject();
        res.put("autoScanEnabled", enabled);
        call.resolve(res);
    }

    @PluginMethod
    public void updateStatus(PluginCall call) {
        if (!FloatingOverlayService.isRunning()) {
            call.resolve(new JSObject().put("updated", false));
            return;
        }
        Intent svcIntent = new Intent(getContext(), FloatingOverlayService.class);
        svcIntent.setAction(FloatingOverlayService.ACTION_UPDATE_STATUS);
        Integer extracted = call.getInt("extractedCount");
        if (extracted != null) {
            svcIntent.putExtra(FloatingOverlayService.EXTRA_EXTRACTED_COUNT, extracted);
        }
        String statusText = call.getString("statusText");
        if (statusText != null) {
            svcIntent.putExtra(FloatingOverlayService.EXTRA_STATUS_TEXT, statusText);
        }
        getContext().startService(svcIntent);
        call.resolve(new JSObject().put("updated", true));
    }

    @PluginMethod
    public void minimizeApp(PluginCall call) {
        try {
            Activity act = getActivity();
            if (act != null) {
                act.moveTaskToBack(true);
            }
            call.resolve(new JSObject().put("minimized", true));
        } catch (Exception e) {
            call.reject("Could not minimize app: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getPendingFrames(PluginCall call) {
        List<FloatingOverlayService.PendingFrameRecord> records =
            FloatingOverlayService.readPendingFrames(getContext());
        JSArray arr = new JSArray();
        for (FloatingOverlayService.PendingFrameRecord rec : records) {
            JSObject item = new JSObject();
            item.put("frameId", rec.frameId);
            item.put("base64", rec.base64);
            item.put("mimeType", "image/jpeg");
            item.put("manual", rec.manual);
            item.put("timestamp", rec.timestampMs);
            arr.put(item);
        }
        JSObject res = new JSObject();
        res.put("frames", arr);
        call.resolve(res);
    }

    @PluginMethod
    public void ackFrame(PluginCall call) {
        String frameId = call.getString("frameId");
        if (frameId != null && !frameId.isEmpty()) {
            FloatingOverlayService.deletePendingFrame(getContext(), frameId);
        }
        call.resolve(new JSObject().put("acked", true));
    }

    @PluginMethod
    public void clearPendingFrames(PluginCall call) {
        FloatingOverlayService.clearAllPendingFrames(getContext());
        call.resolve(new JSObject().put("cleared", true));
    }
}

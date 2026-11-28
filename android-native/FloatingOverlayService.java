package com.studyquiz.ai;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Shader;
import android.graphics.SweepGradient;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native Android ForegroundService providing a 100% AUTOMATIC Continuous Background Scanning
 * Floating AI Orb (WindowManager.TYPE_APPLICATION_OVERLAY) + MediaProjection over YouTube,
 * PW, Unacademy, Chrome, PDFs, or any study app.
 *
 * Strict Orb Controls:
 *  - Runs hands-free automatic frame capture + pixel-difference check every intervalSec (default 6s, min 5s).
 *  - Single Tap on Orb: PAUSE / RESUME automatic scanning (stops/starts rotating neon ring). Never manual screenshot.
 *  - Long Press on Orb: Opens StudyQuiz AI directly to the live quiz.
 *  - Idle Transparency: Fades smoothly from 100% to 10% after idleTimeoutSec without touch; wakes on touch.
 *  - Drag to Bottom Dismiss Zone: Stops MediaProjection, closes session cleanly, removes orb.
 */
public class FloatingOverlayService extends Service {
    private static final String TAG = "StudyQuizFloating";

    public static final String ACTION_START = "com.studyquiz.ai.action.START_FLOATING_OVERLAY";
    public static final String ACTION_STOP = "com.studyquiz.ai.action.STOP_FLOATING_OVERLAY";
    public static final String ACTION_CAPTURE_NOW = "com.studyquiz.ai.action.CAPTURE_NOW";
    public static final String ACTION_SET_AUTOSCAN = "com.studyquiz.ai.action.SET_AUTOSCAN";
    public static final String ACTION_TOGGLE_PAUSE = "com.studyquiz.ai.action.TOGGLE_PAUSE";
    public static final String ACTION_UPDATE_STATUS = "com.studyquiz.ai.action.UPDATE_STATUS";

    public static final String EXTRA_RESULT_CODE = "result_code";
    public static final String EXTRA_RESULT_DATA = "result_data";
    public static final String EXTRA_INTERVAL_SEC = "interval_sec";
    public static final String EXTRA_IDLE_TIMEOUT_SEC = "idle_timeout_sec";
    public static final String EXTRA_IDLE_OPACITY = "idle_opacity";
    public static final String EXTRA_AUTO_DETECT_CHANGES = "auto_detect_changes";
    public static final String EXTRA_AUTO_SCAN_ENABLED = "auto_scan_enabled";
    public static final String EXTRA_ORB_SIZE = "orb_size";
    public static final String EXTRA_EXTRACTED_COUNT = "extracted_count";
    public static final String EXTRA_STATUS_TEXT = "status_text";

    private static final String CHANNEL_ID = "studyquiz_floating_capture_v1";
    private static final int NOTIFICATION_ID = 49021;
    private static final String PENDING_DIR_NAME = "sq_captured_frames";
    private static final int MAX_PENDING_FRAMES = 25;

    public interface ServiceEventListener {
        void onFrameCaptured(
            String frameId,
            String base64Jpeg,
            boolean manual,
            long timestampMs,
            int capturedCount,
            int skippedCount
        );

        void onStateChanged(
            boolean running,
            boolean autoScanEnabled,
            int capturedCount,
            int skippedCount,
            @Nullable String reason
        );
    }

    private static volatile boolean sRunning = false;
    private static volatile boolean sAutoScanEnabled = true;
    private static volatile int sCapturedCount = 0;
    private static volatile int sSkippedCount = 0;
    private static volatile int sExtractedQuestionsCount = 0;
    private static volatile ServiceEventListener sListener = null;

    public static void setEventListener(@Nullable ServiceEventListener listener) {
        sListener = listener;
    }

    public static boolean isRunning() {
        return sRunning;
    }

    public static boolean isAutoScanEnabled() {
        return sAutoScanEnabled;
    }

    public static int getCapturedCount() {
        return sCapturedCount;
    }

    public static int getSkippedCount() {
        return sSkippedCount;
    }

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private ExecutorService ioExecutor;
    private HandlerThread imageThread;
    private Handler imageHandler;

    private WindowManager windowManager;
    private MediaProjection mediaProjection;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;

    private FloatingOrbView orbView;
    private WindowManager.LayoutParams orbParams;

    private View trashZoneView;
    private TextView trashZoneLabel;
    private WindowManager.LayoutParams trashParams;

    private final Object frameLock = new Object();
    private Bitmap latestScreenBitmap;
    private long lastImageCopyMs = 0L;
    private byte[] lastSentSignature = null;

    private int screenWidth = 1080;
    private int screenHeight = 1920;
    private int captureWidth = 720;
    private int captureHeight = 1280;
    private int screenDensityDpi = DisplayMetrics.DENSITY_DEFAULT;

    private int intervalSec = 6;
    private int idleTimeoutSec = 5;
    private float idleOpacity = 0.10f;
    private boolean autoDetectChangesOnly = true;
    private String orbSize = "md";

    private boolean isDragging = false;
    private boolean inDismissZone = false;
    private boolean isOrbIdleFaded = false;

    private final Runnable idleFadeRunnable = new Runnable() {
        @Override
        public void run() {
            if (orbView != null && !isDragging) {
                isOrbIdleFaded = true;
                orbView.animate().alpha(idleOpacity).setDuration(380).start();
            }
        }
    };

    private final Runnable autoScanRunnable = new Runnable() {
        @Override
        public void run() {
            if (!sRunning) return;
            if (sAutoScanEnabled) {
                captureChangedFrameAutomatically();
            }
            mainHandler.postDelayed(this, Math.max(5, intervalSec) * 1000L);
        }
    };

    private final Runnable ringAnimRunnable = new Runnable() {
        @Override
        public void run() {
            if (!sRunning || orbView == null) return;
            if (sAutoScanEnabled) {
                orbView.advanceRingAngle();
                mainHandler.postDelayed(this, 36L);
            }
        }
    };

    private final MediaProjection.Callback projectionCallback = new MediaProjection.Callback() {
        @Override
        public void onStop() {
            Log.i(TAG, "MediaProjection stopped by system/user");
            mainHandler.post(() -> stopSessionInternal("projection_stopped"));
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        ioExecutor = Executors.newSingleThreadExecutor();
        imageThread = new HandlerThread("StudyQuizImageCapture");
        imageThread.start();
        imageHandler = new Handler(imageThread.getLooper());
        createNotificationChannel();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }

        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopSessionInternal("user_stopped");
            return START_NOT_STICKY;
        }

        if (ACTION_TOGGLE_PAUSE.equals(action)) {
            if (sRunning) {
                toggleAutoScanPaused();
            }
            return START_STICKY;
        }

        if (ACTION_SET_AUTOSCAN.equals(action)) {
            if (sRunning) {
                boolean next = intent.getBooleanExtra(EXTRA_AUTO_SCAN_ENABLED, true);
                applyAutoScanState(next);
            }
            return START_STICKY;
        }

        if (ACTION_CAPTURE_NOW.equals(action)) {
            // Kept for backward compatibility; uses automatic change-aware flow
            if (sRunning && sAutoScanEnabled) {
                captureChangedFrameAutomatically();
            }
            return START_STICKY;
        }

        if (ACTION_UPDATE_STATUS.equals(action)) {
            if (intent.hasExtra(EXTRA_EXTRACTED_COUNT)) {
                int nextCount = intent.getIntExtra(EXTRA_EXTRACTED_COUNT, sExtractedQuestionsCount);
                boolean increased = nextCount > sExtractedQuestionsCount;
                sExtractedQuestionsCount = nextCount;
                if (orbView != null) {
                    orbView.setBadgeCount(sExtractedQuestionsCount);
                    if (increased) {
                        triggerGentleSavedPulse();
                    }
                }
            }
            updateNotification();
            return START_STICKY;
        }

        // ACTION_START: Must immediately call startForeground() BEFORE MediaProjection on Android 14+
        startForegroundCompat(buildNotification());

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            Log.e(TAG, "SYSTEM_ALERT_WINDOW permission not granted");
            stopSessionInternal("overlay_permission_missing");
            return START_NOT_STICKY;
        }

        int resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED);
        Intent resultData = getParcelableIntentExtra(intent, EXTRA_RESULT_DATA);
        if (resultCode != Activity.RESULT_OK || resultData == null) {
            Log.e(TAG, "Missing valid MediaProjection resultCode/resultData");
            stopSessionInternal("projection_permission_missing");
            return START_NOT_STICKY;
        }

        intervalSec = Math.max(5, intent.getIntExtra(EXTRA_INTERVAL_SEC, 6));
        idleTimeoutSec = Math.max(2, intent.getIntExtra(EXTRA_IDLE_TIMEOUT_SEC, 5));
        idleOpacity = Math.max(0.10f, Math.min(0.85f, intent.getFloatExtra(EXTRA_IDLE_OPACITY, 0.10f)));
        autoDetectChangesOnly = intent.getBooleanExtra(EXTRA_AUTO_DETECT_CHANGES, true);
        sAutoScanEnabled = intent.getBooleanExtra(EXTRA_AUTO_SCAN_ENABLED, true);
        String requestedSize = intent.getStringExtra(EXTRA_ORB_SIZE);
        if (requestedSize != null && !requestedSize.isEmpty()) {
            orbSize = requestedSize;
        }

        sCapturedCount = 0;
        sSkippedCount = 0;
        sExtractedQuestionsCount = 0;
        lastSentSignature = null;

        try {
            cleanupProjection();
            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
            if (mpm == null) {
                stopSessionInternal("media_projection_unavailable");
                return START_NOT_STICKY;
            }

            mediaProjection = mpm.getMediaProjection(resultCode, resultData);
            if (mediaProjection == null) {
                stopSessionInternal("media_projection_null");
                return START_NOT_STICKY;
            }

            // Mandatory on Android 14+: register callback BEFORE createVirtualDisplay()
            mediaProjection.registerCallback(projectionCallback, mainHandler);

            refreshDisplayMetrics();
            setupVirtualDisplay();
            setupOverlayViews();

            sRunning = true;
            updateNotification();
            notifyState("started");
            scheduleIdleFade();

            // Start smooth neon rotating ring + automatic continuous scanning loop (first scan after 2.5s, then every intervalSec)
            mainHandler.removeCallbacks(ringAnimRunnable);
            if (sAutoScanEnabled) {
                mainHandler.post(ringAnimRunnable);
            }
            mainHandler.removeCallbacks(autoScanRunnable);
            mainHandler.postDelayed(autoScanRunnable, 2500L);
        } catch (Throwable t) {
            Log.e(TAG, "Failed to start FloatingOverlayService", t);
            stopSessionInternal("start_error:" + t.getMessage());
            return START_NOT_STICKY;
        }

        return START_STICKY;
    }

    private void toggleAutoScanPaused() {
        applyAutoScanState(!sAutoScanEnabled);
    }

    private void applyAutoScanState(boolean enabled) {
        sAutoScanEnabled = enabled;
        mainHandler.removeCallbacks(ringAnimRunnable);
        if (orbView != null) {
            orbView.setScanningActive(enabled);
        }
        if (enabled) {
            mainHandler.post(ringAnimRunnable);
            mainHandler.removeCallbacks(autoScanRunnable);
            mainHandler.postDelayed(autoScanRunnable, Math.max(5, intervalSec) * 1000L);
        } else {
            mainHandler.removeCallbacks(autoScanRunnable);
        }
        updateNotification();
        notifyState(enabled ? "resumed" : "paused");
    }

    private void triggerGentleSavedPulse() {
        if (orbView == null) return;
        orbView.setSavedPulse(true);
        mainHandler.postDelayed(() -> {
            if (orbView != null) {
                orbView.setSavedPulse(false);
            }
        }, 700L);
    }

    @SuppressWarnings("deprecation")
    @Nullable
    private Intent getParcelableIntentExtra(Intent source, String key) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return source.getParcelableExtra(key, Intent.class);
        }
        return source.getParcelableExtra(key);
    }

    private void startForegroundCompat(Notification notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (!sRunning) return;
        refreshDisplayMetrics();
        recreateImageReaderForRotation();
        clampOrbInsideScreen();
    }

    private void refreshDisplayMetrics() {
        DisplayMetrics metrics = getResources().getDisplayMetrics();
        screenWidth = Math.max(320, metrics.widthPixels);
        screenHeight = Math.max(320, metrics.heightPixels);
        screenDensityDpi = metrics.densityDpi > 0 ? metrics.densityDpi : DisplayMetrics.DENSITY_DEFAULT;

        int maxLongSide = 1080;
        int longSide = Math.max(screenWidth, screenHeight);
        float scale = longSide > maxLongSide ? ((float) maxLongSide / (float) longSide) : 1.0f;
        captureWidth = Math.max(240, Math.round(screenWidth * scale));
        captureHeight = Math.max(240, Math.round(screenHeight * scale));
        captureWidth = (captureWidth / 2) * 2;
        captureHeight = (captureHeight / 2) * 2;
    }

    @SuppressLint("WrongConstant")
    private void setupVirtualDisplay() {
        if (mediaProjection == null) return;
        imageReader = ImageReader.newInstance(captureWidth, captureHeight, PixelFormat.RGBA_8888, 2);
        imageReader.setOnImageAvailableListener(reader -> {
            Image image = null;
            try {
                image = reader.acquireLatestImage();
                if (image == null) return;

                long now = System.currentTimeMillis();
                if (now - lastImageCopyMs < 900L && latestScreenBitmap != null) {
                    return;
                }
                lastImageCopyMs = now;

                Bitmap copied = imageToBitmap(image);
                if (copied != null) {
                    synchronized (frameLock) {
                        if (latestScreenBitmap != null && !latestScreenBitmap.isRecycled()) {
                            latestScreenBitmap.recycle();
                        }
                        latestScreenBitmap = copied;
                    }
                }
            } catch (Throwable t) {
                Log.w(TAG, "Frame acquire warning: " + t.getMessage());
            } finally {
                if (image != null) {
                    try {
                        image.close();
                    } catch (Exception ignored) {}
                }
            }
        }, imageHandler);

        virtualDisplay = mediaProjection.createVirtualDisplay(
            "StudyQuizScreenCapture",
            captureWidth,
            captureHeight,
            screenDensityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            imageReader.getSurface(),
            null,
            imageHandler
        );
    }

    @SuppressLint("WrongConstant")
    private void recreateImageReaderForRotation() {
        if (virtualDisplay == null || mediaProjection == null) return;
        try {
            ImageReader oldReader = imageReader;
            ImageReader nextReader = ImageReader.newInstance(captureWidth, captureHeight, PixelFormat.RGBA_8888, 2);
            nextReader.setOnImageAvailableListener(reader -> {
                Image image = null;
                try {
                    image = reader.acquireLatestImage();
                    if (image == null) return;
                    long now = System.currentTimeMillis();
                    if (now - lastImageCopyMs < 900L && latestScreenBitmap != null) {
                        return;
                    }
                    lastImageCopyMs = now;
                    Bitmap copied = imageToBitmap(image);
                    if (copied != null) {
                        synchronized (frameLock) {
                            if (latestScreenBitmap != null && !latestScreenBitmap.isRecycled()) {
                                latestScreenBitmap.recycle();
                            }
                            latestScreenBitmap = copied;
                        }
                    }
                } catch (Throwable ignored) {
                } finally {
                    if (image != null) {
                        try {
                            image.close();
                        } catch (Exception ignored) {}
                    }
                }
            }, imageHandler);

            imageReader = nextReader;
            virtualDisplay.resize(captureWidth, captureHeight, screenDensityDpi);
            virtualDisplay.setSurface(nextReader.getSurface());

            if (oldReader != null) {
                try {
                    oldReader.close();
                } catch (Exception ignored) {}
            }
        } catch (Throwable t) {
            Log.w(TAG, "Rotation resize warning: " + t.getMessage());
        }
    }

    @Nullable
    private Bitmap imageToBitmap(Image image) {
        Image.Plane[] planes = image.getPlanes();
        if (planes == null || planes.length == 0) return null;
        ByteBuffer buffer = planes[0].getBuffer();
        if (buffer == null) return null;

        int pixelStride = planes[0].getPixelStride();
        int rowStride = planes[0].getRowStride();
        int width = image.getWidth();
        int height = image.getHeight();
        if (pixelStride <= 0 || width <= 0 || height <= 0) return null;

        int rowPadding = rowStride - pixelStride * width;
        int paddedWidth = width + (rowPadding / pixelStride);

        Bitmap rawBitmap = Bitmap.createBitmap(paddedWidth, height, Bitmap.Config.ARGB_8888);
        rawBitmap.copyPixelsFromBuffer(buffer);
        if (paddedWidth == width) {
            return rawBitmap;
        }
        Bitmap cropped = Bitmap.createBitmap(rawBitmap, 0, 0, width, height);
        rawBitmap.recycle();
        return cropped;
    }

    private int dp(int value) {
        return Math.round(
            TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
            )
        );
    }

    private int getOverlayWindowType() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY;
        }
        @SuppressWarnings("deprecation")
        int legacyType = WindowManager.LayoutParams.TYPE_PHONE;
        return legacyType;
    }

    @SuppressLint("ClickableViewAccessibility")
    private void setupOverlayViews() {
        removeOverlayViews();
        if (windowManager == null) return;

        int sizeDp = "sm".equals(orbSize) ? 50 : "lg".equals(orbSize) ? 66 : 58;
        int sizePx = dp(sizeDp);

        orbView = new FloatingOrbView(this);
        orbView.setScanningActive(sAutoScanEnabled);
        orbView.setBadgeCount(sExtractedQuestionsCount);

        orbParams = new WindowManager.LayoutParams(
            sizePx,
            sizePx,
            getOverlayWindowType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        );
        orbParams.gravity = Gravity.TOP | Gravity.START;
        orbParams.x = Math.max(dp(12), screenWidth - sizePx - dp(14));
        orbParams.y = Math.max(dp(80), (int) (screenHeight * 0.42f));

        final float touchSlop = dp(8);
        final long longPressDelayMs = 550L;

        orbView.setOnTouchListener(new View.OnTouchListener() {
            private float downRawX;
            private float downRawY;
            private int startX;
            private int startY;
            private boolean moved;
            private boolean longPressTriggered;

            private final Runnable longPressRunnable = () -> {
                if (!moved && isDragging) {
                    longPressTriggered = true;
                    isDragging = false;
                    hideTrashZone();
                    openMainApp();
                    scheduleIdleFade();
                }
            };

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        wakeOrbFullOpacity();
                        downRawX = event.getRawX();
                        downRawY = event.getRawY();
                        startX = orbParams.x;
                        startY = orbParams.y;
                        moved = false;
                        longPressTriggered = false;
                        isDragging = true;
                        mainHandler.postDelayed(longPressRunnable, longPressDelayMs);
                        return true;

                    case MotionEvent.ACTION_MOVE:
                        float dx = event.getRawX() - downRawX;
                        float dy = event.getRawY() - downRawY;
                        if (!moved && Math.hypot(dx, dy) > touchSlop) {
                            moved = true;
                            mainHandler.removeCallbacks(longPressRunnable);
                            showTrashZone();
                        }
                        if (moved && orbView != null) {
                            int nextX = Math.max(dp(6), Math.min(screenWidth - orbParams.width - dp(6), Math.round(startX + dx)));
                            int nextY = Math.max(dp(28), Math.min(screenHeight - orbParams.height - dp(16), Math.round(startY + dy)));
                            orbParams.x = nextX;
                            orbParams.y = nextY;
                            safeUpdateViewLayout(orbView, orbParams);

                            boolean nowInTrash = (nextY + orbParams.height / 2) >= (screenHeight - dp(130));
                            if (nowInTrash != inDismissZone) {
                                inDismissZone = nowInTrash;
                                updateTrashZoneStyle(inDismissZone);
                            }
                        }
                        return true;

                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        mainHandler.removeCallbacks(longPressRunnable);
                        boolean wasDragging = isDragging;
                        isDragging = false;
                        hideTrashZone();

                        if (longPressTriggered) {
                            return true;
                        }

                        if (!moved && wasDragging) {
                            // STRICT BEHAVIOR: Single tap ONLY pauses / resumes automatic scanning (NEVER manual screenshot)
                            toggleAutoScanPaused();
                            scheduleIdleFade();
                            return true;
                        }

                        if (inDismissZone) {
                            inDismissZone = false;
                            stopSessionInternal("dragged_to_dismiss");
                            return true;
                        }

                        inDismissZone = false;
                        scheduleIdleFade();
                        return true;
                }
                return false;
            }
        });

        windowManager.addView(orbView, orbParams);
    }

    private void wakeOrbFullOpacity() {
        mainHandler.removeCallbacks(idleFadeRunnable);
        isOrbIdleFaded = false;
        if (orbView != null) {
            orbView.animate().cancel();
            orbView.setAlpha(1.0f);
        }
    }

    private void scheduleIdleFade() {
        mainHandler.removeCallbacks(idleFadeRunnable);
        if (!isDragging) {
            mainHandler.postDelayed(idleFadeRunnable, Math.max(2, idleTimeoutSec) * 1000L);
        }
    }

    private void clampOrbInsideScreen() {
        if (orbView == null || orbParams == null) return;
        orbParams.x = Math.max(dp(6), Math.min(screenWidth - orbParams.width - dp(6), orbParams.x));
        orbParams.y = Math.max(dp(28), Math.min(screenHeight - orbParams.height - dp(16), orbParams.y));
        safeUpdateViewLayout(orbView, orbParams);
    }

    private void showTrashZone() {
        if (windowManager == null || trashZoneView != null) return;

        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.HORIZONTAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(18), dp(11), dp(18), dp(11));

        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(24));
        bg.setColor(Color.parseColor("#E6160D38"));
        bg.setStroke(dp(1), Color.parseColor("#A855F7"));
        box.setBackground(bg);

        trashZoneLabel = new TextView(this);
        trashZoneLabel.setText("×  Drag here to Stop & Remove Orb");
        trashZoneLabel.setTextColor(Color.WHITE);
        trashZoneLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
        trashZoneLabel.setTypeface(Typeface.DEFAULT_BOLD);
        box.addView(trashZoneLabel);

        trashZoneView = box;
        trashParams = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            getOverlayWindowType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
            PixelFormat.TRANSLUCENT
        );
        trashParams.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        trashParams.y = dp(42);

        try {
            windowManager.addView(trashZoneView, trashParams);
        } catch (Exception ignored) {}
    }

    private void updateTrashZoneStyle(boolean active) {
        if (trashZoneView == null || trashZoneLabel == null) return;
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(24));
        bg.setColor(Color.parseColor(active ? "#F0DC2626" : "#E6160D38"));
        bg.setStroke(dp(2), Color.parseColor(active ? "#FCA5A5" : "#A855F7"));
        trashZoneView.setBackground(bg);
        trashZoneLabel.setText(active ? "Release to Stop Session & Save Quiz" : "×  Drag here to Stop & Remove Orb");
    }

    private void hideTrashZone() {
        if (trashZoneView != null && windowManager != null) {
            try {
                windowManager.removeView(trashZoneView);
            } catch (Exception ignored) {}
        }
        trashZoneView = null;
        trashZoneLabel = null;
    }

    private void openMainApp() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            startActivity(launch);
        }
    }

    private void captureChangedFrameAutomatically() {
        if (!sRunning || !sAutoScanEnabled) return;

        Bitmap copyForEncode = null;
        synchronized (frameLock) {
            if (latestScreenBitmap != null && !latestScreenBitmap.isRecycled()) {
                copyForEncode = latestScreenBitmap.copy(Bitmap.Config.ARGB_8888, false);
            }
        }

        if (copyForEncode == null) {
            try {
                if (imageReader != null) {
                    Image img = imageReader.acquireLatestImage();
                    if (img != null) {
                        copyForEncode = imageToBitmap(img);
                        img.close();
                    }
                }
            } catch (Throwable ignored) {}
        }

        if (copyForEncode == null) return;

        final Bitmap frameBitmap = copyForEncode;
        ioExecutor.execute(() -> {
            try {
                byte[] signature = computeLumaSignature(frameBitmap);
                if (autoDetectChangesOnly && lastSentSignature != null) {
                    double diff = computeSignatureDifference(lastSentSignature, signature);
                    if (diff < 0.065) {
                        sSkippedCount += 1;
                        mainHandler.post(() -> notifyState("frame_unchanged"));
                        return;
                    }
                }

                lastSentSignature = signature;

                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                frameBitmap.compress(Bitmap.CompressFormat.JPEG, 78, baos);
                byte[] jpegBytes = baos.toByteArray();
                String base64 = Base64.encodeToString(jpegBytes, Base64.NO_WRAP);

                long ts = System.currentTimeMillis();
                String frameId = "sq_" + ts + "_" + (sCapturedCount + 1);
                savePendingFrameToDisk(FloatingOverlayService.this, frameId, jpegBytes, false, ts);

                sCapturedCount += 1;
                final int currentCaptured = sCapturedCount;
                final int currentSkipped = sSkippedCount;

                mainHandler.post(() -> {
                    updateNotification();
                    ServiceEventListener listener = sListener;
                    if (listener != null) {
                        listener.onFrameCaptured(frameId, base64, false, ts, currentCaptured, currentSkipped);
                    }
                });
            } catch (Throwable t) {
                Log.e(TAG, "Auto-scan frame encode error", t);
            } finally {
                if (!frameBitmap.isRecycled()) {
                    frameBitmap.recycle();
                }
            }
        });
    }

    private byte[] computeLumaSignature(Bitmap bitmap) {
        Bitmap small = Bitmap.createScaledBitmap(bitmap, 16, 16, true);
        int[] pixels = new int[256];
        small.getPixels(pixels, 0, 16, 0, 0, 16, 16);
        small.recycle();
        byte[] sig = new byte[256];
        for (int i = 0; i < 256; i++) {
            int p = pixels[i];
            int r = (p >> 16) & 0xFF;
            int g = (p >> 8) & 0xFF;
            int b = p & 0xFF;
            int luma = (int) (0.299 * r + 0.587 * g + 0.114 * b);
            sig[i] = (byte) (luma & 0xFF);
        }
        return sig;
    }

    private double computeSignatureDifference(byte[] a, byte[] b) {
        if (a.length != b.length || a.length == 0) return 1.0;
        long totalDiff = 0L;
        for (int i = 0; i < a.length; i++) {
            int va = a[i] & 0xFF;
            int vb = b[i] & 0xFF;
            totalDiff += Math.abs(va - vb);
        }
        return (double) totalDiff / (double) (a.length * 255L);
    }

    public static File getPendingDir(Context context) {
        File dir = new File(context.getCacheDir(), PENDING_DIR_NAME);
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    public static synchronized void savePendingFrameToDisk(
        Context context,
        String frameId,
        byte[] jpegBytes,
        boolean manual,
        long timestampMs
    ) {
        try {
            File dir = getPendingDir(context);
            File jpgFile = new File(dir, frameId + ".jpg");
            try (FileOutputStream fos = new FileOutputStream(jpgFile)) {
                fos.write(jpegBytes);
            }
            File metaFile = new File(dir, frameId + ".meta");
            String meta = (manual ? "1" : "0") + "|" + timestampMs;
            try (FileOutputStream fos = new FileOutputStream(metaFile)) {
                fos.write(meta.getBytes(StandardCharsets.UTF_8));
            }
            pruneOldPendingFrames(dir);
        } catch (Exception e) {
            Log.w(TAG, "Could not persist pending frame: " + e.getMessage());
        }
    }

    private static void pruneOldPendingFrames(File dir) {
        File[] jpgs = dir.listFiles((d, name) -> name.endsWith(".jpg"));
        if (jpgs == null || jpgs.length <= MAX_PENDING_FRAMES) return;
        Arrays.sort(jpgs, Comparator.comparingLong(File::lastModified));
        int toRemove = jpgs.length - MAX_PENDING_FRAMES;
        for (int i = 0; i < toRemove; i++) {
            String base = jpgs[i].getName().replace(".jpg", "");
            //noinspection ResultOfMethodCallIgnored
            jpgs[i].delete();
            //noinspection ResultOfMethodCallIgnored
            new File(dir, base + ".meta").delete();
        }
    }

    public static class PendingFrameRecord {
        public final String frameId;
        public final String base64;
        public final boolean manual;
        public final long timestampMs;

        public PendingFrameRecord(String frameId, String base64, boolean manual, long timestampMs) {
            this.frameId = frameId;
            this.base64 = base64;
            this.manual = manual;
            this.timestampMs = timestampMs;
        }
    }

    public static synchronized List<PendingFrameRecord> readPendingFrames(Context context) {
        List<PendingFrameRecord> list = new ArrayList<>();
        File dir = getPendingDir(context);
        File[] jpgs = dir.listFiles((d, name) -> name.endsWith(".jpg"));
        if (jpgs == null || jpgs.length == 0) return list;
        Arrays.sort(jpgs, Comparator.comparingLong(File::lastModified));

        for (File jpg : jpgs) {
            try {
                String frameId = jpg.getName().replace(".jpg", "");
                byte[] bytes = readAllBytes(jpg);
                String base64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
                boolean manual = false;
                long ts = jpg.lastModified();
                File metaFile = new File(dir, frameId + ".meta");
                if (metaFile.exists()) {
                    String metaStr = new String(readAllBytes(metaFile), StandardCharsets.UTF_8);
                    String[] parts = metaStr.split("\\|");
                    if (parts.length >= 2) {
                        manual = "1".equals(parts[0]);
                        ts = Long.parseLong(parts[1]);
                    }
                }
                list.add(new PendingFrameRecord(frameId, base64, manual, ts));
            } catch (Exception ignored) {}
        }
        return list;
    }

    public static synchronized int countPendingFrames(Context context) {
        File dir = getPendingDir(context);
        File[] jpgs = dir.listFiles((d, name) -> name.endsWith(".jpg"));
        return jpgs == null ? 0 : jpgs.length;
    }

    public static synchronized void deletePendingFrame(Context context, String frameId) {
        if (frameId == null || frameId.isEmpty()) return;
        File dir = getPendingDir(context);
        //noinspection ResultOfMethodCallIgnored
        new File(dir, frameId + ".jpg").delete();
        //noinspection ResultOfMethodCallIgnored
        new File(dir, frameId + ".meta").delete();
    }

    public static synchronized void clearAllPendingFrames(Context context) {
        File dir = getPendingDir(context);
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            //noinspection ResultOfMethodCallIgnored
            f.delete();
        }
    }

    private static byte[] readAllBytes(File file) throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = fis.read(buf)) != -1) {
                baos.write(buf, 0, n);
            }
        }
        return baos.toByteArray();
    }

    private void safeUpdateViewLayout(View view, WindowManager.LayoutParams params) {
        if (windowManager == null || view == null) return;
        try {
            if (view.isAttachedToWindow()) {
                windowManager.updateViewLayout(view, params);
            }
        } catch (Exception ignored) {}
    }

    private void removeOverlayViews() {
        hideTrashZone();
        if (orbView != null && windowManager != null) {
            try {
                windowManager.removeView(orbView);
            } catch (Exception ignored) {}
        }
        orbView = null;
    }

    private void cleanupProjection() {
        if (virtualDisplay != null) {
            try {
                virtualDisplay.release();
            } catch (Exception ignored) {}
            virtualDisplay = null;
        }
        if (imageReader != null) {
            try {
                imageReader.close();
            } catch (Exception ignored) {}
            imageReader = null;
        }
        if (mediaProjection != null) {
            try {
                mediaProjection.unregisterCallback(projectionCallback);
                mediaProjection.stop();
            } catch (Exception ignored) {}
            mediaProjection = null;
        }
        synchronized (frameLock) {
            if (latestScreenBitmap != null && !latestScreenBitmap.isRecycled()) {
                latestScreenBitmap.recycle();
            }
            latestScreenBitmap = null;
        }
    }

    private void stopSessionInternal(String reason) {
        mainHandler.removeCallbacks(autoScanRunnable);
        mainHandler.removeCallbacks(ringAnimRunnable);
        mainHandler.removeCallbacks(idleFadeRunnable);

        sRunning = false;
        removeOverlayViews();
        cleanupProjection();
        notifyState(reason);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            @SuppressWarnings("deprecation")
            boolean removeNotif = true;
            stopForeground(removeNotif);
        }
        stopSelf();
    }

    private void notifyState(String reason) {
        ServiceEventListener listener = sListener;
        if (listener != null) {
            listener.onStateChanged(sRunning, sAutoScanEnabled, sCapturedCount, sSkippedCount, reason);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "StudyQuiz Floating Question Finder",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Automatic continuous background question scanning over study apps.");
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification() {
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        Intent openIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (openIntent == null) {
            openIntent = new Intent(this, MainActivity.class);
        }
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        PendingIntent openPi = PendingIntent.getActivity(this, 101, openIntent, piFlags);

        Intent pauseIntent = new Intent(this, FloatingOverlayService.class);
        pauseIntent.setAction(ACTION_TOGGLE_PAUSE);
        PendingIntent pausePi = PendingIntent.getService(this, 102, pauseIntent, piFlags);

        Intent stopIntent = new Intent(this, FloatingOverlayService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 103, stopIntent, piFlags);

        String title = sAutoScanEnabled
            ? "StudyQuiz AI · Auto-Scanning Screen"
            : "StudyQuiz AI · Auto-Scan Paused";
        String contentText = sExtractedQuestionsCount > 0
            ? sExtractedQuestionsCount + " Hindi Qs auto-saved · Tap orb to pause/resume"
            : sAutoScanEnabled
                ? "Auto-checking every " + intervalSec + "s · Tap orb to pause"
                : "Paused · Tap orb to resume auto-scanning";

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_search)
            .setContentTitle(title)
            .setContentText(contentText)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(openPi)
            .addAction(
                sAutoScanEnabled ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                sAutoScanEnabled ? "Pause" : "Resume",
                pausePi
            )
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPi)
            .build();
    }

    private void updateNotification() {
        if (!sRunning) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(NOTIFICATION_ID, buildNotification());
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        sRunning = false;
        removeOverlayViews();
        cleanupProjection();
        if (ioExecutor != null) {
            ioExecutor.shutdownNow();
        }
        if (imageThread != null) {
            imageThread.quitSafely();
        }
        super.onDestroy();
    }

    /**
     * Sleek vector-drawn Floating AI Orb with smooth rotating neon ring when active,
     * calm dimmed paused state when paused, gentle saved pulse, and subtle badge count.
     */
    private class FloatingOrbView extends View {
        private final Paint ringPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint corePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint iconPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint badgeBgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint badgeTextPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Matrix sweepMatrix = new Matrix();

        private boolean scanningActive = true;
        private boolean savedPulse = false;
        private float ringAngle = 0f;
        private int badgeCount = 0;

        public FloatingOrbView(Context context) {
            super(context);
            ringPaint.setStyle(Paint.Style.STROKE);
            ringPaint.setStrokeWidth(dp(3));

            corePaint.setStyle(Paint.Style.FILL);

            iconPaint.setStyle(Paint.Style.STROKE);
            iconPaint.setStrokeWidth(dp(2));
            iconPaint.setStrokeCap(Paint.Cap.ROUND);

            badgeBgPaint.setStyle(Paint.Style.FILL);
            badgeBgPaint.setColor(Color.parseColor("#06B6D4"));

            badgeTextPaint.setColor(Color.WHITE);
            badgeTextPaint.setTextSize(
                TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 9.5f, getResources().getDisplayMetrics())
            );
            badgeTextPaint.setTypeface(Typeface.DEFAULT_BOLD);
            badgeTextPaint.setTextAlign(Paint.Align.CENTER);
        }

        public void setScanningActive(boolean active) {
            this.scanningActive = active;
            invalidate();
        }

        public void setSavedPulse(boolean pulse) {
            this.savedPulse = pulse;
            invalidate();
        }

        public void setBadgeCount(int count) {
            this.badgeCount = Math.max(0, count);
            invalidate();
        }

        public void advanceRingAngle() {
            ringAngle = (ringAngle + 9f) % 360f;
            if (!isOrbIdleFaded) {
                invalidate();
            }
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float w = getWidth();
            float h = getHeight();
            float cx = w / 2f;
            float cy = h / 2f;
            float radius = Math.min(w, h) / 2f - dp(4);

            if (scanningActive) {
                SweepGradient sweep = new SweepGradient(
                    cx,
                    cy,
                    savedPulse
                        ? new int[] {
                            Color.parseColor("#34D399"),
                            Color.parseColor("#22D3EE"),
                            Color.parseColor("#FFFFFF"),
                            Color.parseColor("#34D399"),
                        }
                        : new int[] {
                            Color.parseColor("#A855F7"),
                            Color.parseColor("#22D3EE"),
                            Color.parseColor("#EC4899"),
                            Color.parseColor("#A855F7"),
                        },
                    null
                );
                sweepMatrix.setRotate(ringAngle, cx, cy);
                sweep.setLocalMatrix(sweepMatrix);
                ringPaint.setShader(sweep);
                ringPaint.setStrokeWidth(dp(savedPulse ? 4 : 3));

                corePaint.setShader(
                    new LinearGradient(
                        0, 0, w, h,
                        savedPulse ? Color.parseColor("#065F46") : Color.parseColor("#311068"),
                        Color.parseColor("#0D0829"),
                        Shader.TileMode.CLAMP
                    )
                );
                iconPaint.setColor(Color.parseColor(savedPulse ? "#6EE7B7" : "#67E8F9"));
            } else {
                // Paused state: calm static slate ring (no rotating neon glow)
                ringPaint.setShader(null);
                ringPaint.setColor(Color.parseColor("#64748B"));
                ringPaint.setStrokeWidth(dp(2));

                corePaint.setShader(null);
                corePaint.setColor(Color.parseColor("#E61E293B"));
                iconPaint.setColor(Color.parseColor("#94A3B8"));
            }

            canvas.drawCircle(cx, cy, radius, corePaint);
            canvas.drawCircle(cx, cy, radius, ringPaint);

            // Inner reticle icon (or pause bars when paused)
            if (scanningActive) {
                float box = radius * 0.45f;
                float corner = box * 0.55f;
                float left = cx - box;
                float top = cy - box;
                float right = cx + box;
                float bottom = cy + box;

                canvas.drawLine(left, top + corner, left, top, iconPaint);
                canvas.drawLine(left, top, left + corner, top, iconPaint);
                canvas.drawLine(right - corner, top, right, top, iconPaint);
                canvas.drawLine(right, top, right, top + corner, iconPaint);
                canvas.drawLine(left, bottom - corner, left, bottom, iconPaint);
                canvas.drawLine(left, bottom, left + corner, bottom, iconPaint);
                canvas.drawLine(right - corner, bottom, right, bottom, iconPaint);
                canvas.drawLine(right, bottom, right, bottom - corner, iconPaint);

                iconPaint.setStyle(Paint.Style.FILL);
                canvas.drawCircle(cx, cy, dp(2), iconPaint);
                iconPaint.setStyle(Paint.Style.STROKE);
            } else {
                float barH = radius * 0.56f;
                float gap = dp(4);
                iconPaint.setStrokeWidth(dp(3));
                canvas.drawLine(cx - gap, cy - barH / 2f, cx - gap, cy + barH / 2f, iconPaint);
                canvas.drawLine(cx + gap, cy - barH / 2f, cx + gap, cy + barH / 2f, iconPaint);
                iconPaint.setStrokeWidth(dp(2));
            }

            // Tiny subtle badge on top-right showing total questions saved so far
            if (badgeCount > 0) {
                float badgeR = dp(9);
                float bx = w - badgeR - dp(1);
                float by = badgeR + dp(1);
                badgeBgPaint.setColor(Color.parseColor(savedPulse ? "#10B981" : "#06B6D4"));
                canvas.drawCircle(bx, by, badgeR, badgeBgPaint);
                String label = badgeCount > 99 ? "99+" : String.valueOf(badgeCount);
                Paint.FontMetrics fm = badgeTextPaint.getFontMetrics();
                float textY = by - (fm.ascent + fm.descent) / 2f;
                canvas.drawText(label, bx, textY, badgeTextPaint);
            }
        }
    }
}

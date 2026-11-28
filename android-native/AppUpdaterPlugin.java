package com.studyquiz.ai;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Native Android In-App Auto-Updater Plugin for StudyQuiz AI.
 * Reads installed PackageInfo version, requests REQUEST_INSTALL_PACKAGES permission when needed,
 * downloads the signed release APK over HTTPS (following GitHub CDN redirects) with real-time
 * progress events, validates the APK archive signature header, and launches Android's native
 * Package Installer via FileProvider so existing users update in-place cleanly.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private static final int MAX_REDIRECTS = 8;
    private static final int CONNECT_TIMEOUT_MS = 20000;
    private static final int READ_TIMEOUT_MS = 30000;
    private static final int DOWNLOAD_BUFFER_SIZE = 16384;

    private final ExecutorService downloadExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean isDownloading = new AtomicBoolean(false);

    @Override
    protected void handleOnDestroy() {
        downloadExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    private boolean canInstallPackages() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return true;
        }
        try {
            return getContext().getPackageManager().canRequestPackageInstalls();
        } catch (Exception e) {
            return false;
        }
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageManager pm = ctx.getPackageManager();
            PackageInfo info = pm.getPackageInfo(ctx.getPackageName(), 0);
            long versionCode;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                versionCode = info.getLongVersionCode();
            } else {
                @SuppressWarnings("deprecation")
                int legacyCode = info.versionCode;
                versionCode = legacyCode;
            }
            JSObject res = new JSObject();
            res.put("versionName", info.versionName != null ? info.versionName : "1.0.0");
            res.put("versionCode", versionCode);
            res.put("packageName", ctx.getPackageName());
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Could not read installed app version: " + e.getMessage());
        }
    }

    @PluginMethod
    public void canRequestPackageInstalls(PluginCall call) {
        JSObject res = new JSObject();
        res.put("granted", canInstallPackages());
        call.resolve(res);
    }

    @PluginMethod
    public void requestInstallPermission(PluginCall call) {
        if (canInstallPackages()) {
            JSObject res = new JSObject();
            res.put("granted", true);
            call.resolve(res);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                startActivityForResult(call, intent, "onInstallPermissionResult");
            } catch (Exception e) {
                call.reject("Could not open Install Unknown Apps settings: " + e.getMessage());
            }
        } else {
            JSObject res = new JSObject();
            res.put("granted", true);
            call.resolve(res);
        }
    }

    @ActivityCallback
    private void onInstallPermissionResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject res = new JSObject();
        res.put("granted", canInstallPackages());
        call.resolve(res);
    }

    private void emitProgress(String stage, int percent, long downloadedBytes, long totalBytes) {
        JSObject payload = new JSObject();
        payload.put("stage", stage);
        payload.put("percent", Math.max(0, Math.min(100, percent)));
        payload.put("downloadedBytes", downloadedBytes);
        payload.put("totalBytes", totalBytes);
        notifyListeners("updateDownloadProgress", payload);
    }

    private HttpURLConnection openFollowingRedirects(String initialUrl) throws IOException {
        String currentUrl = initialUrl;
        for (int redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
            if (currentUrl == null || !currentUrl.startsWith("https://")) {
                throw new IOException("Only secure HTTPS update URLs are allowed.");
            }
            URL url = new URL(currentUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("User-Agent", "StudyQuizAI-Android-Updater/1.1");
            conn.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream, */*");

            int code = conn.getResponseCode();
            if (
                code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308
            ) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new IOException("Update server returned a redirect without a target URL.");
                }
                URL nextUrl = new URL(url, location);
                currentUrl = nextUrl.toExternalForm();
                continue;
            }
            return conn;
        }
        throw new IOException("Too many redirects while downloading the update APK.");
    }

    private boolean isValidApkZipHeader(File file) {
        if (file == null || !file.exists() || file.length() < 102400L) {
            return false;
        }
        try (FileInputStream fis = new FileInputStream(file)) {
            int b0 = fis.read();
            int b1 = fis.read();
            return b0 == 0x50 && b1 == 0x4B; // 'P' 'K' ZIP/APK magic bytes
        } catch (IOException e) {
            return false;
        }
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        final String apkUrl = call.getString("url");
        if (apkUrl == null || !apkUrl.trim().startsWith("https://")) {
            call.reject("A valid HTTPS APK download URL is required.");
            return;
        }

        if (!canInstallPackages()) {
            call.reject("INSTALL_PERMISSION_REQUIRED");
            return;
        }

        if (!isDownloading.compareAndSet(false, true)) {
            call.reject("An update download is already in progress.");
            return;
        }

        final Context appContext = getContext().getApplicationContext();

        downloadExecutor.execute(() -> {
            HttpURLConnection conn = null;
            File tmpFile = null;
            try {
                emitProgress("connecting", 0, 0L, -1L);
                conn = openFollowingRedirects(apkUrl.trim());
                int responseCode = conn.getResponseCode();
                if (responseCode < 200 || responseCode >= 300) {
                    throw new IOException(
                        "Update APK not reachable yet (HTTP " + responseCode + "). Please publish the signed APK to GitHub Releases."
                    );
                }

                long totalBytes = conn.getContentLengthLong();
                File updatesDir = new File(appContext.getCacheDir(), "updates");
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    throw new IOException("Could not create local update cache directory.");
                }

                File finalApk = new File(updatesDir, "StudyQuiz-AI-update.apk");
                tmpFile = new File(updatesDir, "StudyQuiz-AI-update.apk.part");
                if (tmpFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmpFile.delete();
                }

                long downloadedBytes = 0L;
                int lastEmittedPercent = -1;
                long lastEmitTimeMs = 0L;

                try (
                    InputStream rawIn = new BufferedInputStream(conn.getInputStream());
                    FileOutputStream out = new FileOutputStream(tmpFile)
                ) {
                    byte[] buffer = new byte[DOWNLOAD_BUFFER_SIZE];
                    int bytesRead;
                    while ((bytesRead = rawIn.read(buffer)) != -1) {
                        out.write(buffer, 0, bytesRead);
                        downloadedBytes += bytesRead;

                        int percent = totalBytes > 0L
                            ? (int) Math.min(99L, (downloadedBytes * 100L) / totalBytes)
                            : 0;
                        long now = System.currentTimeMillis();
                        if (percent != lastEmittedPercent || (now - lastEmitTimeMs) >= 180L) {
                            emitProgress("downloading", percent, downloadedBytes, totalBytes);
                            lastEmittedPercent = percent;
                            lastEmitTimeMs = now;
                        }
                    }
                    out.flush();
                }

                if (!isValidApkZipHeader(tmpFile)) {
                    throw new IOException(
                        "Downloaded file is not a valid Android APK package. Verify the release asset URL."
                    );
                }

                if (finalApk.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    finalApk.delete();
                }
                if (!tmpFile.renameTo(finalApk)) {
                    throw new IOException("Could not finalize downloaded APK file.");
                }
                tmpFile = null;

                emitProgress("installing", 100, downloadedBytes, totalBytes > 0L ? totalBytes : downloadedBytes);

                Uri contentUri = FileProvider.getUriForFile(
                    appContext,
                    appContext.getPackageName() + ".fileprovider",
                    finalApk
                );

                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                Activity act = getActivity();
                if (act != null && !act.isFinishing()) {
                    act.runOnUiThread(() -> {
                        try {
                            act.startActivity(installIntent);
                        } catch (Exception e) {
                            appContext.startActivity(installIntent);
                        }
                    });
                } else {
                    appContext.startActivity(installIntent);
                }

                JSObject res = new JSObject();
                res.put("installedTriggered", true);
                res.put("sizeBytes", downloadedBytes);
                res.put("filePath", finalApk.getAbsolutePath());
                call.resolve(res);
            } catch (Exception e) {
                if (tmpFile != null && tmpFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmpFile.delete();
                }
                call.reject(e.getMessage() != null ? e.getMessage() : "Failed to download and install update.");
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
                isDownloading.set(false);
            }
        });
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.trim().startsWith("https://")) {
            call.reject("A valid HTTPS URL is required.");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject res = new JSObject();
            res.put("opened", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Could not open browser URL: " + e.getMessage());
        }
    }
}

import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

export interface NativeOverlayPermissionsState {
  overlayGranted: boolean;
  notificationGranted: boolean;
  running: boolean;
  autoScanEnabled: boolean;
  capturedCount: number;
  skippedCount: number;
  pendingCount: number;
}

export interface NativeCapturedFrame {
  frameId: string;
  base64: string;
  mimeType: 'image/jpeg';
  manual: boolean;
  timestamp: number;
  capturedCount?: number;
  skippedCount?: number;
}

export interface NativeOverlayStateEvent {
  running: boolean;
  autoScanEnabled: boolean;
  capturedCount: number;
  skippedCount: number;
  reason?: string;
}

export interface StartNativeOverlayOptions {
  intervalSec: number;
  idleTimeoutSec: number;
  idleOpacity: number;
  autoDetectChangesOnly: boolean;
  autoScanEnabled: boolean;
  orbSize: 'sm' | 'md' | 'lg';
}

interface FloatingOverlayPluginInterface {
  checkPermissions(): Promise<NativeOverlayPermissionsState>;
  requestOverlayPermission(): Promise<{ overlayGranted: boolean }>;
  requestNotificationPermission(): Promise<{ granted: boolean }>;
  startOverlaySession(options: StartNativeOverlayOptions): Promise<{ started: boolean }>;
  stopOverlaySession(): Promise<{ stopped: boolean }>;
  captureNow(): Promise<{ triggered: boolean }>;
  setAutoScan(options: { enabled: boolean }): Promise<{ autoScanEnabled: boolean }>;
  updateStatus(options: { extractedCount?: number; statusText?: string }): Promise<{ updated: boolean }>;
  minimizeApp(): Promise<{ minimized: boolean }>;
  getPendingFrames(): Promise<{ frames: NativeCapturedFrame[] }>;
  ackFrame(options: { frameId: string }): Promise<{ acked: boolean }>;
  clearPendingFrames(): Promise<{ cleared: boolean }>;
  addListener(
    eventName: 'screenFrameCaptured',
    listenerFunc: (frame: NativeCapturedFrame) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'overlayStateChanged',
    listenerFunc: (state: NativeOverlayStateEvent) => void
  ): Promise<PluginListenerHandle>;
}

const FloatingOverlayPlugin = registerPlugin<FloatingOverlayPluginInterface>('FloatingOverlay');

export function isNativeAndroidOverlayAvailable(): boolean {
  try {
    return (
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === 'android' &&
      Capacitor.isPluginAvailable('FloatingOverlay')
    );
  } catch {
    return false;
  }
}

export const nativeFloatingOverlay = {
  isAvailable(): boolean {
    return isNativeAndroidOverlayAvailable();
  },

  async checkPermissions(): Promise<NativeOverlayPermissionsState> {
    return FloatingOverlayPlugin.checkPermissions();
  },

  async requestOverlayPermission(): Promise<{ overlayGranted: boolean }> {
    return FloatingOverlayPlugin.requestOverlayPermission();
  },

  async requestNotificationPermission(): Promise<{ granted: boolean }> {
    return FloatingOverlayPlugin.requestNotificationPermission();
  },

  async startOverlaySession(options: StartNativeOverlayOptions): Promise<{ started: boolean }> {
    return FloatingOverlayPlugin.startOverlaySession(options);
  },

  async stopOverlaySession(): Promise<{ stopped: boolean }> {
    return FloatingOverlayPlugin.stopOverlaySession();
  },

  async captureNow(): Promise<{ triggered: boolean }> {
    return FloatingOverlayPlugin.captureNow();
  },

  async setAutoScan(enabled: boolean): Promise<{ autoScanEnabled: boolean }> {
    return FloatingOverlayPlugin.setAutoScan({ enabled });
  },

  async updateStatus(options: {
    extractedCount?: number;
    statusText?: string;
  }): Promise<{ updated: boolean }> {
    return FloatingOverlayPlugin.updateStatus(options);
  },

  async minimizeApp(): Promise<{ minimized: boolean }> {
    return FloatingOverlayPlugin.minimizeApp();
  },

  async getPendingFrames(): Promise<NativeCapturedFrame[]> {
    const res = await FloatingOverlayPlugin.getPendingFrames();
    return Array.isArray(res?.frames) ? res.frames : [];
  },

  async ackFrame(frameId: string): Promise<void> {
    await FloatingOverlayPlugin.ackFrame({ frameId });
  },

  async clearPendingFrames(): Promise<void> {
    await FloatingOverlayPlugin.clearPendingFrames();
  },

  async onFrameCaptured(
    listener: (frame: NativeCapturedFrame) => void
  ): Promise<PluginListenerHandle> {
    return FloatingOverlayPlugin.addListener('screenFrameCaptured', listener);
  },

  async onStateChanged(
    listener: (state: NativeOverlayStateEvent) => void
  ): Promise<PluginListenerHandle> {
    return FloatingOverlayPlugin.addListener('overlayStateChanged', listener);
  },
};

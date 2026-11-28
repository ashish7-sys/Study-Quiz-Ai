import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const androidAppMain = path.join(rootDir, 'android', 'app', 'src', 'main');
const javaPackageDir = path.join(androidAppMain, 'java', 'com', 'studyquiz', 'ai');
const manifestPath = path.join(androidAppMain, 'AndroidManifest.xml');
const nativeSourceDir = path.join(rootDir, 'android-native');

if (!fs.existsSync(manifestPath)) {
  console.error(`ERROR: AndroidManifest.xml not found at ${manifestPath}. Run "npx cap add android" first.`);
  process.exit(1);
}

fs.mkdirSync(javaPackageDir, { recursive: true });

const javaFiles = [
  'MainActivity.java',
  'FloatingOverlayPlugin.java',
  'FloatingOverlayService.java',
];

for (const fileName of javaFiles) {
  const src = path.join(nativeSourceDir, fileName);
  const dst = path.join(javaPackageDir, fileName);
  if (!fs.existsSync(src)) {
    console.error(`ERROR: Missing native Android source file: ${src}`);
    process.exit(1);
  }
  fs.copyFileSync(src, dst);
  console.log(`Copied ${fileName} -> ${path.relative(rootDir, dst)}`);
}

let xml = fs.readFileSync(manifestPath, 'utf8');

const requiredPermissions = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.CAMERA',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION',
];

for (const perm of requiredPermissions) {
  if (!xml.includes(perm)) {
    xml = xml.replace(
      '<application',
      `    <uses-permission android:name="${perm}" />\n\n    <application`
    );
  }
}

const serviceDeclaration = `        <service
            android:name=".FloatingOverlayService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaProjection" />`;

if (!xml.includes('FloatingOverlayService')) {
  xml = xml.replace('</application>', `${serviceDeclaration}\n    </application>`);
}

fs.writeFileSync(manifestPath, xml, 'utf8');
console.log('Patched AndroidManifest.xml with overlay, MediaProjection foreground service, and permissions.');

const nativeResDir = path.join(nativeSourceDir, 'res');
const androidResDir = path.join(androidAppMain, 'res');
if (fs.existsSync(nativeResDir)) {
  fs.cpSync(nativeResDir, androidResDir, { recursive: true, force: true });
  const customSplash = path.join(nativeResDir, 'drawable', 'splash.png');
  if (fs.existsSync(customSplash) && fs.existsSync(androidResDir)) {
    for (const entry of fs.readdirSync(androidResDir)) {
      if (entry.startsWith('drawable')) {
        const splashTarget = path.join(androidResDir, entry, 'splash.png');
        if (fs.existsSync(splashTarget)) {
          fs.copyFileSync(customSplash, splashTarget);
        }
      }
    }
  }
  console.log('Installed custom StudyQuiz AI app launcher icons & splash screens (logo.png) into android/app/src/main/res/.');
}


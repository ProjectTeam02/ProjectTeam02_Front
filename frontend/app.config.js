/** EAS 파일 변수 또는 로컬 Android 클라이언트 설정을 Expo 네이티브 빌드에 연결합니다. */
const fs = require('node:fs');
const path = require('node:path');

module.exports = ({ config }) => {
  const source = process.env.GOOGLE_SERVICES_JSON || './google-services.json';
  const file = path.resolve(__dirname, source);
  const configured = fs.existsSync(file);
  if (!configured && process.env.GOOGLE_SERVICES_JSON) {
    throw new Error('GOOGLE_SERVICES_JSON이 가리키는 Android 클라이언트 설정 파일을 찾을 수 없습니다.');
  }
  // EAS 비밀 파일은 빌드 서버에서만 제공됩니다. 로컬 설정 조회와 개발용 빌드는 파일 없이도 허용합니다.
  const releaseApk = process.env.EAS_BUILD_PLATFORM === 'android' && process.env.EAS_BUILD_PROFILE === 'apk';
  if (releaseApk && !configured) {
    throw new Error('학습 알림에 필요한 Firebase 설정이 없습니다. EAS production의 GOOGLE_SERVICES_JSON 파일을 확인해 주세요.');
  }
  if (configured) {
    let services;
    try {
      services = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      throw new Error('Firebase Android 클라이언트 설정 파일의 JSON을 읽을 수 없습니다.');
    }
    const app = Array.isArray(services?.client) && services.client.find(client =>
      client?.client_info?.android_client_info?.package_name === config.android.package);
    if (!app) throw new Error('Firebase Android 클라이언트의 패키지 이름이 앱 설정과 일치하지 않습니다.');
    // 같은 패키지라도 발신자 ID와 앱 ID가 없으면 FCM 토큰을 발급할 수 없습니다.
    const sender = services.project_info?.project_number;
    if (!sender || !services.project_info?.project_id ||
        !app.client_info.mobilesdk_app_id?.startsWith(`1:${sender}:android:`) ||
        !app.api_key?.some(key => key?.current_key)) {
      throw new Error('Firebase Android 앱 정보가 불완전합니다. 콘솔에서 google-services.json을 다시 받아 주세요.');
    }
  }
  return {
    ...config,
    android: { ...config.android, ...(configured && { googleServicesFile: source }) },
    extra: { ...config.extra, androidPushConfigured: configured },
  };
};

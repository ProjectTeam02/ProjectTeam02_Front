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
  if (configured) {
    let services;
    try {
      services = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      throw new Error('Firebase Android 클라이언트 설정 파일의 JSON을 읽을 수 없습니다.');
    }
    const matches = Array.isArray(services?.client) && services.client.some(client =>
      client?.client_info?.android_client_info?.package_name === config.android.package);
    if (!matches) throw new Error('Firebase Android 클라이언트의 패키지 이름이 앱 설정과 일치하지 않습니다.');
  }
  return {
    ...config,
    android: { ...config.android, ...(configured && { googleServicesFile: source }) },
    extra: { ...config.extra, androidPushConfigured: configured },
  };
};

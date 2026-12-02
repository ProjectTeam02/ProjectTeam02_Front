/** 실제 Firebase 키를 사용하지 않고 EAS 파일 경로와 패키지 검사를 검증합니다. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
const require = createRequire(import.meta.url);
const { GoogleServices } = require('@expo/config-plugins').AndroidConfig;

test('Android 설정 파일이 있는 빌드만 Firebase Gradle 플러그인과 클라이언트 파일을 포함한다', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leren-push-config-'));
  const configPath = path.join(dir, 'app.config.cjs');
  const localFile = path.join(dir, 'google-services.json');
  const easFile = path.join(dir, 'eas-file');
  const nativeFile = path.join(dir, 'packaged-client.json');
  t.after(() => {
    for (const file of [configPath, localFile, easFile, nativeFile]) fs.rmSync(file, { force: true });
    fs.rmdirSync(dir);
  });
  fs.copyFileSync(new URL('../app.config.js', import.meta.url), configPath);
  const configure = require(configPath);
  const previous = process.env.GOOGLE_SERVICES_JSON;
  t.after(() => { if (previous === undefined) delete process.env.GOOGLE_SERVICES_JSON; else process.env.GOOGLE_SERVICES_JSON = previous; });
  delete process.env.GOOGLE_SERVICES_JSON;
  const config = { android: { package: 'test.leren.mobile' }, extra: { eas: { projectId: 'test' } } };
  const plain = configure({ config });
  assert.equal(plain.extra.androidPushConfigured, false);
  assert.equal(GoogleServices.getGoogleServicesFilePath(plain), null);
  assert.equal(GoogleServices.applyPlugin(plain, 'dependencies { }'), 'dependencies { }');
  const client = JSON.stringify({ client: [{ client_info: { android_client_info: { package_name: config.android.package } } }] });
  fs.writeFileSync(localFile, client);
  assert.equal(configure({ config }).android.googleServicesFile, './google-services.json');
  process.env.GOOGLE_SERVICES_JSON = easFile;
  assert.throws(() => configure({ config }), /찾을 수 없습니다/);
  fs.writeFileSync(easFile, JSON.stringify({ client: [] }));
  assert.throws(() => configure({ config }), /패키지 이름/);
  fs.writeFileSync(easFile, client);
  const result = configure({ config });
  assert.equal(result.extra.androidPushConfigured, true);
  assert.equal(result.android.googleServicesFile, easFile);
  assert.deepEqual(result.extra.eas, config.extra.eas);
  assert.match(GoogleServices.setClassPath(result, 'dependencies { }'), /com.google.gms:google-services/);
  assert.match(GoogleServices.applyPlugin(result, 'dependencies { }'), /com.google.gms.google-services/);
  await GoogleServices.setGoogleServicesFile(result, dir, nativeFile);
  assert.equal(fs.readFileSync(nativeFile, 'utf8'), client);
});

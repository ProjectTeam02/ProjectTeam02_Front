# Leren Android APK 빌드와 배포

EAS의 `apk` 프로필은 JavaScript 번들과 캐릭터 이미지를 포함하는 Android 릴리스 APK를 만듭니다. 설치한 앱은 Expo Go와 Metro 없이 시작합니다. 로그인·학습·AI 질문에는 인터넷과 운영 API가 필요합니다.

| 항목 | 값 |
| --- | --- |
| 팀 Expo 프로젝트 | `@leren/frontend` |
| Android 앱 ID | `com.leren.frontend.dev` |
| 앱 표시 이름 | `Leren` |
| 최초 EAS 배포 버전 | `1.0.0`, `versionCode` 1 |
| 운영 API | `https://lerenapp.com` |

## 배포용 APK 만들기

배포 전 [Expo Android 푸시 설정](https://docs.expo.dev/push-notifications/fcm-credentials/)에서 다음 두 항목을 확인합니다.

- **앱 수신 설정**은 Firebase 프로젝트의 Android 앱 `com.leren.frontend.dev`에서 받은 `google-services.json`입니다. 팀 Expo 프로젝트의 `production` 환경에 `GOOGLE_SERVICES_JSON` 파일 변수로 등록합니다. EAS의 Android `apk` 빌드는 파일이 없거나 앱 정보가 일치하지 않으면 중단됩니다. 로컬에서는 `frontend/google-services.json`을 사용합니다. 파일이 없는 개발 환경에서도 계정의 알림 시간은 저장할 수 있습니다.
- **서버 발송 권한**은 같은 Firebase 프로젝트에서 발급한 서비스 계정 키를 팀 Expo 프로젝트의 Android 앱에 FCM V1 자격 증명으로 연결합니다. 서비스 계정 키는 앱 코드, APK, 빌드 환경 변수, Git 저장소에 넣지 않습니다.

GitHub에서 내려받은 저장소 루트에서 `frontend/`로 이동합니다. 팀 Expo 계정으로 로그인하면 `app.json`에 연결된 프로젝트를 사용합니다.

```powershell
Set-Location frontend
npm.cmd ci
npx.cmd eas-cli@latest login
npx.cmd eas-cli@latest build --platform android --profile apk
```

후속 배포에는 같은 앱 ID와 팀의 기존 Android 서명 키를 사용합니다. 새 APK를 배포할 때 `app.json`의 `expo.android.versionCode`를 올립니다. 빌드 상태가 `Finished`이면 EAS 완료 화면의 APK 링크를 테스터에게 공유합니다. 내부 배포 링크는 기본 설정에서 링크를 가진 사람이 다운로드할 수 있습니다. [Expo APK 빌드](https://docs.expo.dev/build-reference/apk/) · [내부 배포](https://docs.expo.dev/build/internal-distribution/) · [Android 앱 서명](https://developer.android.com/studio/publish/app-signing)

`apk` 프로필은 운영 API 주소와 생성 도구 설정을 번들에 넣습니다. AI 튜터는 사용자가 질문을 전송하면 기본으로 동작합니다. API 주소에는 서버 origin을 사용하고 모델 공급자 키와 서버 인증정보는 서버에서 관리합니다. [Expo 공개 환경변수](https://docs.expo.dev/guides/environment-variables/)

### 업로드 파일 확인

저장소 루트의 `.easignore`는 `frontend/` 소스·설정·에셋을 포함하고, 로컬 환경 파일·서명 파일·생성된 Android/iOS 폴더를 제외합니다. 업로드 크기가 비정상적으로 작거나 빌드가 준비 단계에서 종료되면 `frontend/`에서 아래 명령으로 업로드 대상의 로컬 복사본을 확인합니다.

```powershell
$archive = Join-Path $env:TEMP ('leren-eas-archive-' + [guid]::NewGuid().ToString('N'))
npx.cmd eas-cli@latest build:inspect --platform android --profile apk --stage archive --output $archive
```

복사본에 `frontend/package.json`, `frontend/app.json`, `frontend/src/`, `frontend/assets/characters/`가 있는지 확인합니다. Windows에서 EAS가 `frontend` 디렉터리를 건너뛰지 않도록 루트 허용 규칙은 `!/frontend`로 작성합니다. 최초 배포의 80바이트 압축 문제는 이 규칙을 고친 뒤 해결됐습니다. [Expo 업로드 검사](https://docs.expo.dev/build-reference/easignore/#check-which-files-eas-cli-uploads)

## 설치 및 테스트

1. Android 휴대폰에서 EAS 링크를 열고 다운로드한 APK를 눌러 설치합니다. Android가 설치 권한을 요청하면 APK를 연 브라우저나 파일 앱에 해당 권한을 허용합니다.
2. 에뮬레이터에서는 `frontend/`에서 `npx.cmd eas-cli@latest build:run --platform android`를 실행한 뒤 완료된 `apk` 빌드를 선택합니다. 앱 목록의 `Leren` 아이콘으로 다시 실행할 수 있습니다.
   푸시 테스트에는 Google Play 서비스가 있는 Android 이미지와 Firebase 설정이 포함된 APK가 필요합니다. 앱과 학습 알림 채널을 모두 허용한 뒤 학습 알림 화면에서 기기 등록 완료를 확인합니다. 웹에서는 계정 설정만 저장합니다. 새 문제 준비 알림은 서버가 `reviewReadyEnabled`를 지원할 때만 보이며 기본값은 꺼짐입니다.
3. 로그인 후 **마이페이지 → 직업·장착 코스튬 → 직업 미리보기**에서 각 캐릭터의 선택 이미지를 확인합니다. 이미지 표시를 오프라인에서 바로 확인하려면 설치한 앱을 다음 링크로 엽니다.

   ```powershell
   adb shell am start -W -a android.intent.action.VIEW -d 'leren://jobs?preview=1' -p com.leren.frontend.dev
   ```

4. 네트워크 연결 상태에서 이메일 로그인·일반 퀴즈 응시·AI 튜터 질문을 확인합니다. 카카오를 사용하는 경우 인증 후 `leren://auth/callback`으로 복귀하는지 확인합니다.

### 앱을 닫았다가 다시 열 때

모바일에서 이 버전으로 처음 로그인한 뒤 앱을 닫았다가 엽니다. 로그인이 유지되고 본인의 홈이 표시되는지 확인합니다. 이때 기기 보안 저장소에 보관한 갱신 토큰을 서버가 검증합니다. 통신 실패 시 다시 시도할 수 있고, 서버에서 세션이 만료되거나 취소되면 다시 로그인합니다. 직접 로그아웃한 뒤에도 재실행해 이전 계정이 열리지 않는지 확인합니다. 웹은 탭의 메모리만 사용합니다.

### 에뮬레이터와 갤럭시에서 이 기기의 수신 확인

새 알림 카드가 포함된 APK와 `POST /api/v1/users/me/devices/test-push`를 지원하는 백엔드가 필요합니다. 두 기기에서 각각 확인합니다. 계정에 저장한 스위치와 시각은 공유하지만, 권한과 알림 채널은 기기별로 다릅니다.

1. **마이 → 프로필 · 설정 → 학습 알림 설정**의 **이 기기의 알림 상태**에서 **알림 허용하기**를 누릅니다. 시스템이 재요청을 허용하지 않으면 **기기 설정 열기**로 이동합니다. 앱 알림 권한이 있어도 학습 알림 채널이 꺼져 있으면 **학습 알림 설정 열기**를 눌러 해당 채널을 켭니다.
2. 앱으로 돌아와 **허용됨 · 켜짐 · 등록 완료**를 확인합니다. 등록이 실패하면 인터넷 연결과 에뮬레이터의 Google Play 서비스를 확인한 뒤 **기기 연결 다시 시도**를 누릅니다.
3. **테스트 알림 보내기**를 한 번 누릅니다. 예약 시간이나 스위치를 바꾸거나 설정을 저장할 필요가 없습니다. 테스트 알림은 이 기기만 대상으로 하며 예약 횟수와 2시간 제한에 포함되지 않습니다. 같은 계정으로 두 기기를 시험할 때는 15초 이상 간격을 둡니다.
4. 알림 창에서 **테스트 알림이 도착했어요!**를 눌러 수신 확인 문구가 표시되는지 봅니다. 알림이 보여도 누르지 않았다면 **알림을 받았어요**로 직접 확인할 수 있습니다. 접수만 된 상태와 구분합니다. 알림이 보이지 않으면 **아직 안 왔어요 → 알림 문제 확인하기**로 이동합니다.

### 정해진 시간에 받는 학습 알림과 새 문제 준비 알림 확인

1. 오늘 예약 알림 발송 이력이 없는 테스트 계정으로 로그인하고 오늘 학습 달력에 미완료 일정을 하나 둡니다. **학습 알림 설정**에서 시작 알림을 켜고 한국 시간으로 3분 뒤를 저장합니다.
2. 다시 열었을 때 저장한 시각이 맞는지와 이 기기의 **등록 완료** 상태를 각각 확인합니다. 일정 안내를 함께 켜면 두 알림의 간격에 따라 합쳐질 수 있습니다.
3. 로그인 상태를 유지한 채 홈 화면으로 나가거나 최근 앱 목록에서 앱을 닫고, 예정 시각에 알림 창에 Leren 알림이 한 번 표시되는지 확인합니다. Android 설정의 강제 종료는 앱을 다시 열 때까지 수신을 중단시킬 수 있습니다.
4. 일정 안내와 학습 시작 알림은 종류별로 하루 한 번까지 발송합니다. 서버가 꺼진 시각의 정시 알림은 나중에 자동으로 재발송되지 않습니다. 같은 날 다시 확인할 때는 발송 이력이 없는 별도 테스트 계정을 사용합니다. 서버의 `SENT` 기록과 실제 단말 도착은 구분해서 기록합니다.
5. 새 문제 준비 알림은 별도로 켭니다. 복습 노트에서 유사 문항을 모두 풀고 새 문제를 요청합니다. 생성과 검수 대기 중에는 다른 화면으로 이동할 수 있습니다. 승인 후 푸시를 눌러 해당 원문의 유사 문항이 열리는지 확인합니다.

`INSTALL_FAILED_UPDATE_INCOMPATIBLE`는 같은 앱 ID로 설치된 개발 앱의 서명이 EAS APK와 다를 때 발생합니다. 개발 앱의 데이터를 보존하려면 새 에뮬레이터를 사용합니다. 기존 에뮬레이터의 앱을 제거하면 해당 기기에 저장된 앱 데이터가 지워집니다. [Expo 설치 안내](https://docs.expo.dev/build-reference/apk/)

## Windows 로컬 릴리스 확인

Android Studio SDK, JDK와 프로젝트가 요구하는 NDK를 준비합니다. `frontend/`에서 다음을 실행합니다.

```powershell
$env:EXPO_PUBLIC_API_URL = 'https://lerenapp.com'
if (!(Test-Path android)) { npx.cmd expo prebuild --platform android --no-install }
Push-Location android
.\gradlew.bat :app:assembleRelease
Pop-Location
```

`android/app/build/outputs/apk/release/app-release.apk`가 로컬 확인용 파일입니다. 생성된 네이티브 폴더에 Expo 설정을 다시 적용할 때는 보존할 로컬 변경을 확인한 뒤 Prebuild의 `--clean` 옵션을 사용합니다. 팀 배포 파일은 EAS의 기존 팀 키로 서명합니다. [Expo 로컬 릴리스 빌드](https://docs.expo.dev/guides/local-app-production/)

Windows에서 `Filename longer than 260 characters`가 발생하면 더 짧은 체크아웃 경로를 사용하거나 Android Studio SDK Manager에서 CMake 3.31.6을 설치합니다. CMake를 변경할 때는 Windows의 긴 경로 지원을 켜고 로컬 Gradle 사용자 설정 `%USERPROFILE%\.gradle\gradle.properties`에 `android.cmakeVersion=3.31.6`을 지정합니다. [Expo Windows 경로 안내](https://docs.expo.dev/troubleshooting/windows-long-paths/)

## 캐릭터 이미지 교체

`frontend/assets/characters/`에서 아래 파일명을 유지합니다. 기존 원본은 투명 배경의 88×88 PNG입니다. 선택 화면에서 세 파일을 정적으로 불러오므로, 교체한 뒤 APK를 다시 빌드하면 새 이미지가 들어갑니다. [Expo 정적 에셋](https://docs.expo.dev/develop/user-interface/assets/)

| 직업 | 파일명 |
| --- | --- |
| 검사 | `leren_warrior.png` |
| 마법사 | `leren_mage.png` |
| 궁수 | `leren_archer.png` |

## 최초 배포 확인 범위

- 2026-11-11에 로컬 Gradle 릴리스 APK를 에뮬레이터에서 비행기 모드로 시작해 세 캐릭터의 선택 이미지를 확인했습니다.
- 2026-11-12에 데스크탑 작업본에서 팀 서명 APK를 빌드했습니다. Android 에뮬레이터 설치·시작과 Expo 계정 없이 다운로드되는 것을 확인했습니다. 작업 순서는 [개발일지](../개발일지.md#2026-11-12)에 있습니다.
- GitHub 반영 후보에서 타입 검사, 린트, 자동 테스트 66개를 통과했습니다. Android JavaScript 번들 검사에서 캐릭터 PNG 세 장과 운영 API 주소를 확인했고, EAS 업로드 검사에서 필요한 소스·설정·이미지를 확인했습니다.
- 실기기 이메일·카카오 로그인, 운영 계정으로 학습 완료, 실제 AI 모델 답변은 후속 확인 항목입니다.

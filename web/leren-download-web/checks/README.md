# 다운로드 페이지 브라우저 검사

Node.js 20 이상과 Google Chrome이 설치된 환경에서 이 폴더로 이동해 실행합니다. 처음 두 명령은 최초 설치 때만 필요합니다.

```powershell
npm ci
npx playwright install webkit
npm test
```

Chrome과 Playwright WebKit을 각각 새 프로필로 열어 `../public`을 검사합니다. 서버는 실행 중에만 컴퓨터 내부의 임시 포트를 사용합니다. 브라우저의 외부 요청을 차단하므로 파일 다운로드와 원격 서비스 상태는 확인하지 않습니다. WebKit과 작은 화면 검사는 Safari 실기기 시험과 구분합니다.

화면에 표시된 QR을 해독해 최신 APK 링크와 비교합니다. 다운로드 영역과 QR 창에 복사 버튼이 없는지, Esc 키와 닫기 버튼으로 QR 창을 닫을 수 있는지도 확인합니다.

첫 화면, 페이지 하단의 FAQ, 개인정보처리방침을 두 브라우저에서 캡처하려면 아래 명령을 사용합니다. 1440×900과 390×844 PNG가 `results/`에 저장됩니다.

```powershell
$env:LEREN_SCREENSHOTS = '1'
npm test
```

실패한 검사 화면과 오류 기록은 운영체제 임시 폴더의 `leren-download-web-test-results/`에 저장됩니다. 배포본을 바꿀 때는 `browser.spec.cjs`의 최신 APK 주소와 이전 빌드 목록도 함께 갱신하세요.

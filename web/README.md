# Leren 웹사이트

앱 설치를 안내하는 다운로드 사이트와 추가 문항을 검수하는 관리자 사이트입니다. 두 사이트는 각각 별도의 Cloudflare Pages 프로젝트에 배포합니다. Expo 앱은 저장소의 `frontend/`에서 관리합니다.

| 사이트 | 배포할 디렉터리 | 주요 기능 |
| --- | --- | --- |
| [다운로드](https://leren-download.pages.dev/) | `leren-download-web/public/` | APK 버전과 설치 방법, QR 코드, 탐험·전투·튜터 미리보기, FAQ |
| [문항 검수](https://leren-admin.pages.dev/) | `leren-admin-web/live/` | 검수 대기·이력 조회, 원문과 근거 확인, 요청자 전용 승인·재사용 승인·반려 |

## 다운로드 사이트

이 문서가 있는 `web/`에서 아래 명령을 실행한 후 [로컬 미리보기](http://127.0.0.1:8000/)를 엽니다. APK 버튼과 QR 코드는 실제 배포 파일을 가리킵니다.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory leren-download-web/public
```

- [브라우저 검사 안내](leren-download-web/checks/README.md)에 따라 Chrome과 WebKit에서 탐색, 모바일 배치, APK 주소, QR 코드, FAQ를 확인합니다.
- 폰트는 배포 폴더에 포함되어 있습니다. 본문을 바꿀 때는 `frontend/`에서 `npm ci`를 실행하고 Python 환경에 `fonttools`를 설치한 후, `web/`에서 `python leren-download-web/checks/rebuild_fonts.py --write`로 사용 글자를 갱신합니다. `--check` 옵션으로 결과를 확인합니다.
- `python leren-download-web/checks/package_site.py`는 정적 파일만 모아 배포용 ZIP을 만듭니다. 패키징에는 Python 3.10 이상을 권장합니다.

## 관리자 사이트

`live/_worker.js`가 정적 리소스를 제공하고 검수 요청을 백엔드의 `/api/v1/admin/reviews`로 전달합니다. Cloudflare Access로 사이트 접근을 제한하며, 백엔드가 인증 정보와 검수자 권한을 확인합니다. 정적 HTML만 열어서는 실제 검수 기능을 사용할 수 없습니다.

- Node.js 24에서 `node --test leren-admin-web/worker.test.mjs`로 외부 호출 없이 요청 경로, 인증 전달, 본문 제한, 오류 처리를 검사합니다.
- `python leren-admin-web/pack_live.py`는 Worker를 포함한 배포 파일 7개로 ZIP을 만듭니다. 두 패키징 명령 모두 로컬 파일만 생성합니다.
- 별도 환경에서는 먼저 전용 Access 정책과 백엔드 검수자 설정을 준비하고 Worker의 `SITE`와 `BACKEND`를 해당 환경에 맞춰야 합니다. 서버 설정 절차는 백엔드 저장소의 `docs/admin-review.md`에 있습니다. 승인과 반려는 대상 서버의 문항 상태를 변경합니다.

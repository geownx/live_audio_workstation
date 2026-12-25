# LIVE AUDIO WORKSTATION

무대 배치도부터 X32 조작까지, 라이브 음향 작업을 한곳에서 하는 웹앱입니다. 라이브 클럽, 콘서트, 뮤지컬·연극, 강연·행사, 예배에서 쓸 수 있습니다. 휴대폰, 아이패드, 컴퓨터에서 모두 쓸 수 있고, 한 번 열어 두면 인터넷이 끊겨도 열립니다.

| | 할 수 있는 일 |
|---|---|
| 설계 | 시작 구성(라이브 클럽, 콘서트, 뮤지컬·연극, 어쿠스틱, 강연·행사, 예배), 무대 배치도, 입력·출력 리스트, Patch, Stagebox |
| 확인 | 신호 흐름도, 오류 점검(포트 겹침, 48V, 짝 안 맞는 Stereo 등), 지난번과 비교 |
| 공연 | **공연 화면**: 지금 순서·다음 순서, 예상 종료 시각, Main과 고른 채널, Mute All, Feedback·Clip 경고, RTA만 크게. 휴대폰을 가로로 돌리면 RTA만 화면에 가득 나옵니다 |
| 현장 | X32 Mixer, 연주자 Monitor, SuperRack 전환과 비상 버튼, RTA·공진 분석과 측정값 저장, Snapshot(P16 포함), Line Check, Cue Sheet, 계산기 |
| 문서 | 인쇄·PDF, 엑셀, CSV, 배치도·흐름도 PNG·SVG, 콘솔 사양표, 채널 라벨, 짐 싸기 목록 |

## X32 연결

브라우저는 콘솔에 직접 신호(UDP)를 보낼 수 없습니다. 콘솔과 같은 공유기에 연결된 **컴퓨터에 PC 앱**을 켜 두면, 휴대폰과 아이패드는 그 컴퓨터를 거쳐 조작합니다.

1. 웹사이트의 `X32 Mixer`에서 PC 앱을 받아 설치합니다.
   - Windows: "Windows의 PC 보호"가 나오면 `추가 정보` > `실행`. 방화벽 창이 나오면 **개인 네트워크**를 허용합니다.
   - Mac: 처음 한 번은 막힙니다. `시스템 설정` > `개인정보 보호 및 보안` 맨 아래에서 `그래도 열기`를 누르고, "로컬 네트워크" 허용을 묻는 창에서 허용합니다.
   - 돈을 내고 받는 개발자 서명이 없어서 나오는 경고입니다.
2. 앱을 열면 콘솔을 자동으로 찾습니다. 안 나오면 콘솔 `SETUP > network`의 IP 주소를 입력합니다.
3. 처음에는 **잠긴 상태**입니다. `잠김`을 눌러야 조작됩니다.
4. 휴대폰·아이패드는 `연결` 탭에서 접속을 허용하고 QR 코드를 찍습니다. 연주자용 번호로는 자기 Monitor만 바꿀 수 있습니다.

> **처음 연결할 때는 앰프나 스피커를 끄거나 줄이고 시험하세요.** 이 앱은 가상 콘솔로만 시험했고 실제 X32에서는 아직 확인하지 못했습니다.

### 공연 화면

- `Cue Sheet`에 곡·멘트·휴식·무대 전환을 넣고 `공연 화면`을 엽니다. 메뉴가 사라지고 공연 중에 필요한 것만 남습니다. 화면도 꺼지지 않습니다.
- 순서마다 길이를 적고 `공연 시작`을 누르면 예상 종료 시각이 나옵니다. `끝나야 하는 시각`을 넘길 것 같으면 몇 분 넘는지 알려 줍니다. 길이를 안 적은 순서는 계산에서 빠집니다.
- 오른쪽 위 설정에서 보여줄 채널과 DCA를 8개까지 고릅니다.
- `Mute All`은 잘못 눌리지 않게 0.5초 길게 눌러야 합니다. 풀 때는 한 번만 누르면 됩니다.
- X32에 연결하면 콘솔 RTA가, 연결하지 않으면 휴대폰 마이크 RTA가 나옵니다. `Analyzer`와 X32 `RTA·공진`에서도 휴대폰을 가로로 돌리면 RTA만 보입니다.

### P16·Aviom (Personal Mixer)

- `출력 > P16·Aviom`에서 1번부터 16번까지 보낼 채널을 고릅니다. `자동으로 채우기`는 자리가 모자라면 보컬부터 남기고, `드럼 묶어서 채우기`는 드럼을 Stereo Bus 하나로 묶어 두 칸만 씁니다.
- **P16:** X32의 ULTRANET 단자에서 바로 갑니다. `X32로 보내기`를 누르면 콘솔의 P16 출력 16개와 드럼 묶음 Send까지 넣고, 들어갔는지 다시 읽어 확인합니다. 보내기 전에 콘솔의 ROUTING 화면과 앱의 `지금 콘솔` 칸이 같은지 꼭 비교하세요.
- **Aviom, Allen & Heath ME, Roland M-48, 그 외:** 채널표 만들기, 연결 방법 안내, 점검까지 됩니다. 콘솔로 보내기는 없습니다.
- 채널표는 `문서`에서 인쇄하거나 엑셀로 받습니다. 연주자 기기의 음량은 앱에서 바꿀 수 없습니다.

### SuperRack

- `SuperRack` 탭에서 거칠 채널을 고르고 연결하면 X32의 입력 경로를 카드(PLAY)로 바꿉니다. 컴퓨터의 오디오 장치와 SuperRack의 채널은 미리 맞춰 두어야 합니다.
- 소리가 안 오면 화면 맨 위에 빨간 띠가 뜹니다. **비상: 원래 소리로**(PC는 F9)를 누르면 SuperRack을 빼고 콘솔 소리로 바로 돌아갑니다. 자동으로 돌아가게 할 수도 있습니다.
- 이 앱이 바꾸는 것은 X32의 경로뿐입니다. SuperRack 안의 플러그인은 조작하지 않습니다.

## 웹사이트로 올리기 (GitHub Pages)

`main`에 올리면 `.github/workflows/pages.yml`이 테스트하고 배포합니다. 저장소 `Settings > Pages > Source`를 **GitHub Actions**로 한 번 바꿔야 합니다.

PC 앱은 저장소의 `Actions > PC 앱 > Run workflow`에서 **공개**를 켜고 실행하면 만들어집니다. GitHub의 Windows·Mac 컴퓨터에서 설치하고 켜 본 뒤, 통과해야만 공개됩니다. 끝나면 웹사이트에 받기 버튼이 생깁니다. 다음 버전을 낼 때는 `desktop/package.json`의 `version`을 먼저 올립니다.

## 로그인 켜기 (Firebase, 무료 Spark 요금제)

설정 전에는 로그인 버튼이 보이지 않고 이 기기에만 저장됩니다.

1. <https://console.firebase.google.com> 에서 프로젝트를 만듭니다. Google 애널리틱스는 꺼도 됩니다.
2. `Authentication > 로그인 방법`에서 **이메일/비밀번호**와 **Google**을 켭니다.
3. `Authentication > 설정 > 승인된 도메인`에 웹사이트 주소(예: `아이디.github.io`)를 추가합니다.
4. `Firestore Database`를 만듭니다. 위치는 서울 `asia-northeast3`, **프로덕션 모드**로 시작합니다.
5. Firestore의 `규칙` 탭에 [`firestore.rules`](firestore.rules) 내용을 그대로 붙여 넣고 게시합니다. **이 단계를 빼면 저장이 되지 않습니다.**
6. `프로젝트 설정 > 내 앱 > 웹(</>)`을 추가하고, 나온 `apiKey`, `authDomain`, `projectId`, `appId`를 [`src/config.ts`](src/config.ts)의 `live`에 넣습니다. 이 네 값은 공개돼도 되는 값이고, 자료는 5번 규칙이 지킵니다.

PC 앱에서는 이메일로만 로그인할 수 있습니다. Google이 앱 안의 로그인 창을 막기 때문입니다.

## 개발

Node 22 이상이 필요합니다.

```bash
npm ci
npm run dev                  # 화면 개발
npm test                     # 자동 테스트
npm run build                # dist/ 만들기
node bridge/server.mjs       # PC 앱 없이 X32 연결: http://127.0.0.1:5032
cd desktop && npm ci && npm start   # PC 앱 실행 (먼저 npm run build)
```

보안 규칙 시험(Java 필요):

```bash
npx firebase-tools emulators:exec --project demo-law --only auth,firestore "npx vitest run tests/rules.test.ts"
```

| 폴더 | 내용 |
|---|---|
| `src/domain` | 프로젝트 자료, 점검 규칙, 콘솔 사양 |
| `src/audio` | FFT, RTA, LUFS, 공진 찾기 |
| `src/x32` | OSC, 콘솔 화면, SuperRack 전환, 가상 콘솔 |
| `src/store` | 기기 저장(IndexedDB)과 Firebase 동기화 |
| `bridge` | 브라우저와 X32를 잇는 프로그램 |
| `desktop` | PC 앱(Electron) |

## 시험한 것과 남은 문제

통과한 것
- 자동 테스트 111개, Firestore 보안 규칙 4개
- 두 기기로 가입, 동기화, 오프라인 수정, 공유, 계정 삭제(Firebase 에뮬레이터)
- 휴대폰·아이패드·컴퓨터 크기에서 화면 15개와 공연 화면(휴대폰 가로 포함)
- PC 앱과 가상 X32를 UDP로 연결해 Mute, 연주자 초대, SuperRack 비상 전환

아직 확인하지 못한 것
- 실제 X32, SuperRack, P16, Aviom. 모두 가상 콘솔로만 시험했습니다. X32의 P16 신호 번호는 공개 자료로 맞춘 것입니다.
- 실제 Windows·Mac에서 설치 파일 열기
- 실제 아이폰·아이패드. 같은 크기의 Chromium으로만 봤습니다.
- 콘솔 사양은 검색으로 찾은 제조사 자료에서 옮겼습니다. 모르는 값은 `미확인`으로 표시합니다.
- Analyzer의 숫자는 디지털 신호 크기(dBFS)이며 음압(dB SPL) 측정이 아닙니다.

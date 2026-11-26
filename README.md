# 3교시 12월 회비 정산 웹앱

KAIST AIC 50기 3교시 28명이 이름을 누르면 **12월에 낼 돈 / 돌려받을 돈**을 바로 확인하고,
돌려받을 사람은 **환급 계좌를 직접 저장**하는 웹앱입니다. 총무는 Google 로그인으로 전체 현황·계좌·송금 완료를 관리합니다.

- 화면: 정적 파일(`public/`) → **Firebase Hosting** 또는 **Vercel** 어디든 배포
- 데이터: **Firebase Firestore** (환급 계좌, 12월 회비·입금 계좌 설정, 총무 장부)
- 로그인: 회원은 로그인 없이 사용(저장할 때만 자동 익명 로그인), 총무는 Google 로그인

```
kaist-3gyosi-dues/
├─ public/
│  ├─ index.html          화면(디자인)
│  ├─ app.js              계산·저장·총무 화면 로직
│  ├─ members.js          28명 납부·참석 데이터, 일정, 기본 입금 계좌  ← 데이터 바뀌면 여기만 수정
│  └─ firebase-config.js  Firebase 웹앱 설정값                          ← 1회 입력
├─ firestore.rules        보안 규칙(총무 이메일 지정)                    ← 1회 입력
├─ firebase.json / .firebaserc   Firebase Hosting 설정
└─ vercel.json            Vercel 설정
```

---

## 1. Firebase 프로젝트 준비 (공통, 약 10분)

1. https://console.firebase.google.com → **프로젝트 추가** (예: `kaist-3gyosi`). Google Analytics는 꺼도 됩니다.
2. **Firestore Database** → 데이터베이스 만들기 → 위치 `asia-northeast3 (서울)` → **프로덕션 모드**.
3. **Authentication** → 시작하기 → 로그인 방법에서 **익명**과 **Google** 두 개를 사용 설정.
4. **프로젝트 설정(톱니바퀴) → 일반 → 내 앱 → 웹(</>)** 으로 앱 등록 → 표시되는 `firebaseConfig` 값을
   `public/firebase-config.js`에 붙여넣기.
5. `firestore.rules`의 `'ADMIN_EMAIL@gmail.com'`을 **총무 Google 계정 이메일**로 바꾸기.
6. `.firebaserc`의 `YOUR_PROJECT_ID`를 프로젝트 ID로 바꾸기.

> `firebase-config.js` 값은 공개돼도 괜찮은 값입니다. 계좌번호는 `firestore.rules`가 막아서 **본인과 총무만** 읽을 수 있습니다.

## 2-A. Firebase Hosting으로 배포 (추천: 한 곳에서 끝)

Node.js 18 이상이 설치된 PC에서:

```bash
npm install -g firebase-tools
firebase login
cd kaist-3gyosi-dues
firebase deploy            # 화면(hosting) + 보안 규칙(firestore) 한 번에 배포
```

배포 주소: `https://<프로젝트ID>.web.app`

## 2-B. Vercel로 배포

1. 보안 규칙은 Firebase에 따로 올립니다(1회):
   ```bash
   npm install -g firebase-tools && firebase login
   cd kaist-3gyosi-dues && firebase deploy --only firestore:rules
   ```
2. 화면 배포 — 둘 중 하나:
   - **GitHub 연동**: 이 폴더를 GitHub 저장소에 올림 → https://vercel.com/new 에서 Import →
     Framework Preset **Other**, Root Directory는 저장소 루트 그대로 → Deploy (`vercel.json`이 `public/`을 배포하도록 설정돼 있음)
   - **CLI**: `npm i -g vercel && cd kaist-3gyosi-dues && vercel --prod`
3. Firebase 콘솔 → **Authentication → 설정 → 승인된 도메인**에 Vercel 주소(예: `kaist-3gyosi.vercel.app`)를 추가.
   (안 하면 총무 Google 로그인이 `auth/unauthorized-domain` 오류로 막힙니다.)

## 3. 배포 후 확인

1. 배포 주소 접속 → 아무 이름이나 눌러 금액이 나오는지 확인.
2. 맨 아래 **총무 로그인** → 총무 Google 계정으로 로그인 → 총무 화면이 뜨면 성공.
   (다른 계정이면 "총무 권한이 없어요"가 표시됩니다.)
3. 총무 화면에서 **12월 회비 금액**과 **입금 계좌**를 확인하고 **설정 저장**을 한 번 눌러 Firestore에 기록.
4. 돌려받을 사람 이름(예: 박수웅)으로 테스트 계좌를 저장 → 총무 화면 "돌려줄 계좌"에 `본인 입력`으로 뜨는지 확인 →
   Firestore 콘솔에서 `accounts` 테스트 문서 삭제.

## 4. 운영 팁

- **데이터 수정**: 참석·납부가 바뀌면 `public/members.js`의 해당 줄만 고치고 다시 배포
  (`firebase deploy --only hosting` 또는 Vercel은 GitHub push만 하면 자동 배포).
- **현재 잔액(반납 전)**: `members.js`의 `BASE_BALANCE`(1,235,060원)를 실제 통장 잔액에 맞게 수정.
- **계좌 정정**: 회원이 다시 저장하면 최신 값으로 덮어씁니다. 카톡으로 받은 계좌는 총무 화면 **계좌 입력**으로 넣으면 `총무 입력`이 우선합니다.
- **정산이 끝나면** Firestore의 `accounts`, `ledger` 컬렉션을 삭제해 계좌 정보를 남기지 않는 것을 권장합니다.
- 장난성 저장이 걱정되면 Firebase **App Check(reCAPTCHA v3)** 를 추가로 켤 수 있습니다(선택).

## 5. 로컬에서 미리 보기

```bash
cd kaist-3gyosi-dues/public
python3 -m http.server 8080      # 또는: npx serve .
# http://localhost:8080
```

`firebase-config.js`가 `YOUR_...` 그대로면 **계산 전용 모드**로 열립니다(금액 확인·카톡 문구 복사만 가능).

## 계산 기준

- 월 회비 5만원 = 전체 모임 2회 × 2.5만원
- 회비를 낸 달에 빠진 모임은 1회당 2.5만원 환급, 회비를 안 낸 달에 참석한 모임은 1회당 2.5만원 납부
- 환급액은 12월 회비에서 먼저 빼고 남는 금액만 주고받음 (12월 선납자는 선납분 차감)
- "12/9 모임 불참 예정"을 체크하면 12/9 몫 2.5만원을 환급(12/23 수료 만찬은 모두 참석 전제)

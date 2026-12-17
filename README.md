# 수학여행 조별 체크인 웹 시스템

> **2026-12-17 소스 백업:** 기존 Firebase 프로젝트 `schooltrip-checkin`은 종료된 프로젝트입니다. 이 저장소는 원본 소스를 보존하며, 실제 운영/시연 전 새 Firebase 프로젝트와 연결해야 합니다. `public/js/firebase-config.example.js`를 복사해 `firebase-config.js`를 작성하고, `.firebaserc` 및 Functions의 Storage bucket 설정을 새 프로젝트로 변경하세요. 인증 사용자 내보내기 파일, 실제 Firebase 설정, 캐시 및 node_modules는 포함하지 않습니다. 학생 데이터는 별도 복구 대상입니다.

초등학교 수학여행 조별 자유활동용 **모바일 우선** 체크인 웹앱입니다.  
학생은 로그인하지 않고 **반 → 조**를 선택한 뒤 체크인하거나 미션으로 이동합니다.  
교사는 관리자 화면에서 실시간으로 현황을 확인합니다.

Firebase 연결은 이 프로젝트에 이미 되어 있습니다.

> 보안 한계: 학생 로그인·조 비밀번호가 없으므로, 다른 반/조의 체크인을 대신 제출하는 것까지는 막을 수 없습니다. 대신 학생에게 기존 제출 내용·사진을 보여주지 않고, 관리자 전용 데이터와 사진 조회는 차단합니다.

---

## 학생 이용 흐름

```text
/  반 선택
        ↓
/groups/?classId=...  조 선택
        ↓
/group/?classId=...&groupId=...  조 허브
        ↓
   체크인 또는 미션
```

- 체크인 목록: `/checkin/?classId=...&groupId=...`
- 체크인 제출: `/checkin/form/?classId=...&groupId=...&scheduleId=...`
- 미션 선택: `/mission/?classId=...&groupId=...`

체크인 완료 표시는 **이 브라우저 세션의 메모리**만 사용합니다. 학생 화면은 `checkins`를 읽지 않습니다.

---

## 구현 완료 항목

- [x] 첫 화면에서 Firestore 활성 반 카드 선택
- [x] 조 카드에 조 이름 + 학생 전체 이름
- [x] 조 허브 (체크인 / 미션)
- [x] 일정별 체크인 카드 (`openAt` / `closeAt` 상태 구분)
- [x] 사진 촬영·선택, 클라이언트 리사이즈(긴 변 1600px, JPEG ~0.78)
- [x] 상태 `normal` / `caution` / `help` + 전달사항
- [x] 업로드+Firestore 저장 성공 후에만 완료 표시
- [x] 학생은 기존 사진·메모·상태를 조회하지 않음
- [x] 관리자 Email/Password 로그인 + `adminUsers` 권한 검증 (비밀번호는 코드에 없음)
- [x] 미로그인 시 관리자 URL 차단
- [x] 반 / 조 / 학생 CRUD (코드에 명단 고정 없음)
- [x] 여러 명 일괄 추가, 학생 조 이동, 정렬(▲▼)
- [x] 체크인 일정(설명, open/close 창) 관리
- [x] 대시보드 실시간(`onSnapshot`) + 반 필터 + 조별 기록
- [x] 문서 ID `{scheduleId}_{groupId}` 재제출
- [x] 체크인 기록 검색/개별 삭제/전체 삭제
- [x] Firestore / Storage Security Rules
- [x] 미션 자리 (독립기념관 / 에버랜드 준비중)

---

## 폴더 구조

```text
fieldtrip-checkin/
  firebase.json
  firestore.rules
  storage.rules
  public/
    index.html                 반 선택
    groups/  group/            조 선택 / 조 허브
    checkin/ form/ complete/
    mission/ independence/ everland/
    admin/   dashboard|classes|schedules|history/
    css/   common.css · checkin.css · admin.css
    js/
      firebase-config.js
      firebase-init.js
      student/  data.js · session.js · home.js · groups.js · hub.js
      checkin/  list.js · form.js · complete.js
      mission/  select.js · placeholder.js
      admin/    auth.js · nav.js · data.js · …
      common/   utils.js · ui.js · storage-photos.js
```

---

## Firestore 데이터 구조

| 컬렉션 | 설명 |
|--------|------|
| `classes/{classId}` | 반 (`name`, `sortOrder`, `createdAt`) |
| `groups/{groupId}` | 조 (`classId`, `name`, `sortOrder`) |
| `students/{studentId}` | 학생 (`classId`, `groupId`, `name`, `sortOrder`) |
| `checkinSchedules/{id}` | 일정 (`name`, `date`, `time`, `description`, `openAt`, `closeAt`, `sortOrder`, …) |
| `checkins/{scheduleId}_{groupId}` | 제출 기록 + 스냅샷 필드 |
| `adminUsers/{uid}` | `{ role: "admin" }` |
| `groupAccess/{code}` | 예전 조 코드용 (학생 UI 미사용, 관리자만 접근) |

---

## Firebase Console에서 직접 해야 할 설정

1. **Authentication** → Email/Password 활성화
2. **관리자 계정 생성** (아래 절 참고)
3. Firestore / Storage / Hosting 사용
4. 규칙 배포:

```bash
firebase deploy --only firestore:rules,storage
```

5. 호스팅 배포:

```bash
firebase deploy --only hosting
```

> `adminUsers`는 규칙상 클라이언트에서 쓸 수 없습니다. Console에서만 생성하세요.

---

## 관리자 계정 만들기

코드에 들어 있는 관리자 이메일은 다음과 같습니다. **비밀번호는 코드에 없습니다.**

```text
teacher@fieldtrip-checkin.com
```

실제 운영 비밀번호 예: Firebase Authentication은 **6자 이상**이어야 합니다. (`1234!`는 5자라 계정 생성이 거부됩니다. `1234!!`처럼 6자 이상으로 설정하세요.)

### 1) Authentication 사용자 추가

1. [Firebase Console](https://console.firebase.google.com/) → 프로젝트 `schooltrip-checkin`
2. **Build → Authentication** 에서 Email/Password가 켜져 있는지 확인
3. **Users → Add user**
4. Email: `teacher@fieldtrip-checkin.com`
5. Password: 6자 이상 (예: `1234!!`)
6. **Add** 후 목록에 표시된 **User UID**를 복사

이메일 생성이 거부되면 다른 이메일을 만든 뒤 `public/js/admin/auth.js`의 `ADMIN_EMAIL`을 그 주소로 바꾸세요.

### 2) adminUsers 문서 추가

1. **Build → Firestore Database → + Start collection** (이미 `adminUsers`가 있으면 문서만 추가)
2. Collection ID: `adminUsers`
3. Document ID: **방금 복사한 UID** (자동 ID 사용 금지)
4. 필드:

| 필드 | 타입 | 값 |
|------|------|-----|
| `role` | string | `admin` |

저장합니다. `role`이 `admin`이 아니면 로그인해도 대시보드에 들어갈 수 없습니다.

---

## Security Rules 요약

### Firestore
- 학생(비로그인): `classes`, `groups`, `students`, `checkinSchedules` 읽기
- 학생: `checkins` **읽기 금지**, 검증된 create/update만
- 학생: `adminUsers` 읽기 금지
- 관리자: Auth + `adminUsers/{uid}.role == "admin"` 이면 기록 읽기/삭제, 명단·일정 관리

### Storage
- 경로: `checkin-photos/{scheduleId}_{groupId}.jpg`
- 학생(비로그인): JPEG 업로드/덮어쓰기만 (읽기 금지)
- 로그인한 교사: 사진 읽기/삭제

배포:

```bash
firebase deploy --only firestore:rules,storage
```

---

## 로컬 실행 / 배포 방법

```bash
cd c:\projects\fieldtrip-checkin

firebase login
firebase use schooltrip-checkin
firebase serve --only hosting
firebase deploy
```

---

## 수학여행 전 테스트 체크리스트

- [ ] 메인에서 1~4반 카드가 보이는지
- [ ] 반 → 조 → 조원 이름 → 허브
- [ ] 체크인 일정 카드 / 제출 / 완료 표시
- [ ] 다른 기기에서 같은 조 진입 시 이전 사진·메모가 안 보이는지
- [ ] 미션 두 카드(준비중)
- [ ] 오른쪽 위 선생님 로그인 (비밀번호만)
- [ ] 관리자 대시보드 반 필터 · 사진 · 조 기록
- [ ] 반/조/학생/일정 CRUD
- [ ] 로그아웃 후 `/admin/dashboard/` 직접 접속 차단
- [ ] 느린 네트워크에서 전송 중 중복 클릭 방지

---

## 개인정보 원칙

저장하지 않음: 전화번호, 주민번호, 주소, 생년월일, 상세 의료기록  
저장함: 학생 이름, 조별 사진, 최소 상태(정상/확인/도움), 선택적 전달 메모

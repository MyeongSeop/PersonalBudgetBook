# 가계부 (PersonalBudgetBook)

개인용 가계부 웹앱. Next.js 16 + Neon(Postgres), Vercel 배포. 접근 제한 없음(개인용).

## 기능

### 홈
- 이번 달 쓸 수 있는 돈 = 월 수입 + 추가 수입 − 목표 저축 − 지출 (예산 초과 시 빨간색, 설정 전에는 지출 합계만 표시)
- 빠른 입력: 지출/수입, 금액(쉼표 자동), +1천/+1만/+5만/+10만, 카테고리, 메모, 날짜. Enter로 저장, 카테고리·날짜는 유지
- 카테고리별 목표 대비 사용액과 남은 금액
- 날짜별 내역, 눌러서 수정/삭제, 이전/다음 달 이동

### 통계
- 월별(최근 12개월) / 연별 지출 그래프
- 기간 선택 → 카테고리별 금액·비율 → 카테고리 선택 → 상세 내역(높은 순/낮은 순/최신 순)

### 설정
- 월 수입, 목표 저축, 카테고리별 소비 목표: 저장한 달부터 적용, 지난달 기록은 그대로
- 카테고리 추가/이름 변경/삭제(소프트 삭제, 지난 내역 유지)
- CSV 내보내기(엑셀용 BOM 포함)

### PC 화면 (1024px 이상)
모바일 화면은 그대로 두고 넓은 화면에서만 레이아웃이 바뀐다.
- 왼쪽 사이드바 메뉴
- 홈: 요약 5개(하루 평균 지출, 남은 날 기준 하루 쓸 수 있는 돈 추가), 일별 지출 그래프(하루 예산 점선, 초과일 빨간색), 카테고리 필터가 있는 내역 표
- 통계: 큰 그래프 + 평균/최고 기간, 카테고리 목록과 상세를 좌우로, 전월(전년) 대비 증감
- 설정: 2열 배치

### PWA
manifest와 아이콘 포함. 폰에서 "홈 화면에 추가"하면 앱처럼 열린다 (iPhone은 Safari에서).

### Claude 앱 커넥터 (MCP)
카드 승인 문자나 결제 캡처를 Claude 앱에 넣으면 Claude가 분석해서 가계부에 추가한다. Claude 구독 안에서 동작하고 별도 AI API 비용은 없다.
- 엔드포인트: `app/api/mcp/[secret]/route.ts` (상태 없는 Streamable HTTP, JSON 응답만)
- 도구: `list_categories`, `add_transactions`(최대 50건, 전부 성공 또는 전부 실패, 중복 의심 알림), `get_month_summary`, `delete_transaction`
- 접근 제어: URL 경로의 비밀 문자열(`MCP_SECRET`, 32자 이상). 없거나 틀리면 404
- 등록: claude.ai 설정 → 커넥터 → 커스텀 커넥터 추가 → `https://<배포 주소>/api/mcp/<MCP_SECRET>`
- 주소가 유출되면 Vercel에서 `MCP_SECRET`을 바꾸고 재배포한 뒤 커넥터를 다시 등록

### 결제 문자 자동 기록 (문자함)
폰(Android, MacroDroid)이 결제 문자 알림을 서버 문자함에 쌓고, Claude가 커넥터로 읽어서 기록한다.
- 수신: `POST https://<배포 주소>/api/inbox/<MCP_SECRET>`, 본문은 알림 텍스트 그대로(text/plain). 10분 안의 같은 내용은 무시
- 처리: Claude에게 "문자함 정리해줘" → `list_inbox`로 읽고 `process_inbox`로 반영 (확인 없이)
- 중복 제거(서버 `lib/inbox.ts`): 같은 날짜·금액·종류의 직접 입력 내역이 있으면 건너뛰고 그 내역에 연결. 같은 금액 여러 건은 개수로 비교
- 승인 취소: 최근 31일 안의 같은 금액 지출 중 가장 최근 것을 삭제. 같은 묶음 안의 승인+취소는 둘 다 무시
- 문자 상태: pending → done / duplicate / cancelled / skipped

## 환경변수 (Vercel)

| 이름 | 용도 |
|---|---|
| `DATABASE_URL` | Neon 연결 문자열 (Vercel Storage에서 Neon 연결 시 자동 등록) |
| `MCP_SECRET` | 커넥터 주소용 비밀 문자열 (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |

## 구조

- `lib/calc.ts`: 계산·포맷 로직(순수 함수), `lib/calc.test.ts`로 점검
- `lib/db.ts`: Neon 연결, 첫 요청 때 테이블과 기본 카테고리 자동 생성
- `lib/queries.ts`: 월 데이터 조회 (웹 API와 커넥터가 같이 사용)
- `lib/api.ts`: 입력 검증, API 오류 처리
- `app/api/*`: month, transactions, settings, categories, stats, export, mcp, inbox
- `components/*`: 화면. `ClientOnly`로 브라우저에서만 렌더링(사용자 기준 날짜 사용)

DB 테이블: `categories`, `transactions`, `month_settings`(월별 시작 적용), `category_goals`(월별 시작 적용), `inbox`(폰에서 받은 결제 문자)

## 실행

`.env.local`에 `DATABASE_URL`(필요하면 `MCP_SECRET`)을 넣고:

```
npm install
npm run dev
npm test   # 계산 로직 점검
```

`main`에 push하면 Vercel이 자동으로 배포한다.

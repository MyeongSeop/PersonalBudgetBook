# 가계부 (PersonalBudgetBook)

개인용 가계부 웹앱. Next.js + Neon(Postgres), Vercel 배포.

- 홈: 이번 달 남은 지출 가능 금액, 빠른 입력, 카테고리별 예산, 내역 수정/삭제
- 통계: 월별/연별 지출 그래프 → 카테고리별 → 상세 내역 정렬
- 설정: 월 수입, 목표 저축, 카테고리별 목표(저장한 달부터 적용), 카테고리 관리, CSV 내보내기

## 실행

`DATABASE_URL`(Neon 연결 문자열)을 `.env.local`에 넣고:

```
npm install
npm run dev
npm test   # 계산 로직 자체 점검
```

테이블과 기본 카테고리는 첫 요청 때 자동으로 만들어져요.

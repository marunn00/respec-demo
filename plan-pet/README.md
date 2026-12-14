# 하루의 책상

학교와 학원 시간을 잠그고, 오늘 할 수 있는 블록만 보여주는 일정 학습 펫이다. 날짜, 빈 시간, 보상은 모델이 아니라 코드가 계산한다.

## 실행

```bash
npm --prefix "자율주제 팀프로젝트 (로컬)/respecDev-work/plan-pet" start
```

브라우저에서 `http://127.0.0.1:8789` 를 연다. 개발용 시계는 아래처럼 켠다.

```bash
npm --prefix "자율주제 팀프로젝트 (로컬)/respecDev-work/plan-pet" run dev
```

테스트:

```bash
npm --prefix "자율주제 팀프로젝트 (로컬)/respecDev-work/plan-pet" test
```

데이터 파일은 macOS에서 `~/Library/Application Support/respec-plan-pet/plan.sqlite` 에 둔다. `PLAN_PET_DB=:memory:` 또는 `PLAN_PET_PORT` 로 바꿀 수 있다.

외부 패키지는 쓰지 않는다. 공용 계산은 `packages/pet-workframe` 을 가져온다.

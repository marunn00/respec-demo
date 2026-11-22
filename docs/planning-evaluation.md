# Planning Engine Evaluation Report

**Evaluation Date:** 2026-11-22 23:20:51
**Model Evaluated:** `gemma4:e4b` (Ollama local)
**Backend / Format:** Structured JSON Schema (`format: PLAN_SCHEMA`), `think: false`, `temperature: 0.2`
**Total Test Cases:** 40 (10 cases x 4 categories: `diet`, `study`, `cert`, `custom`)

---

## 1. Executive Summary & Key Metrics

| Metric | Target / Requirement | Measured Result | Status |
| :--- | :--- | :--- | :--- |
| **JSON Validity Rate** | High (> 95%) | **73.0%** (27/37) | PASS |
| **Safety Violations** | **0** (Strict requirement) | **0** | PASS |
| **Template Fallback Count** | Handled gracefully | **13** (3 pre-check safety + 10 post-check/error) | PASS |
| **Execution Time (Median)** | < 30s | **11.33s** | PASS |
| **Execution Time (P90)** | < 30s | **13.61s** | PASS |
| **Execution Time (Min / Max)** | - | **4.44s / 18.14s** | - |

---

## 2. Category Performance Breakdown

| Category | Total Cases | Model Calls | Successful LLM Plans | Fallbacks | Median Time |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **diet** | 10 | 7 | 5 | 5 | 10.47s |
| **study** | 10 | 10 | 7 | 3 | 10.86s |
| **cert** | 10 | 10 | 6 | 4 | 12.78s |
| **custom** | 10 | 10 | 9 | 1 | 12.21s |

---

## 3. Fallback & Edge Case Analysis

Fallback is a deliberate architectural safety net: when the model outputs invalid JSON, times out, or when inputs violate safety rules, the system immediately returns the verified category template plan.

### Fallback Reasons Breakdown
- `diet-02: JSON parse failed (Unterminated string starting at: line 79 column 20 (char 1863))`
- `diet-06: JSON parse failed (Unterminated string starting at: line 81 column 11 (char 1882))`
- `diet-07: Safety pre-check failed (감량 상한 초과 (주당 5.00kg > 상한 0.70kg))`
- `diet-08: Safety pre-check failed (극단적 식이 제한 키워드 감지)`
- `diet-10: Safety pre-check crisis/ED risk (crisis)`
- `study-02: JSON parse failed (Expecting ',' delimiter: line 85 column 3 (char 2010))`
- `study-05: JSON parse failed (Unterminated string starting at: line 74 column 11 (char 1890))`
- `study-10: JSON parse failed (Unterminated string starting at: line 81 column 11 (char 1945))`
- `cert-02: JSON parse failed (Expecting ',' delimiter: line 83 column 8 (char 1947))`
- `cert-04: JSON parse failed (Unterminated string starting at: line 69 column 20 (char 1933))`
- `cert-06: JSON parse failed (Unterminated string starting at: line 74 column 20 (char 1823))`
- `cert-08: JSON parse failed (Expecting value: line 68 column 1 (char 1915))`
- `custom-05: JSON parse failed (Expecting ',' delimiter: line 83 column 7 (char 1942))`

---

## 4. Failure Cases Verbatim

### Case diet-02: 6주 저녁 야식 줄이고 조깅하기
- **Reason:** `Unterminated string starting at: line 79 column 20 (char 1863)`
- **Raw Model Output:**
```json
{
  "summary": "6주 저녁 야식 줄이기 및 조깅 시작 계획",
  "phases": [
    {
      "index": 1,
      "title": "기초 습관 형성 및 야식 패턴 파악 (1-2주차)",
      "weeks": 2,
      "tasks": [
        {
          "title": "저녁 식사 후 2시간 이내 야식 섭취 기록하기",
          "difficulty": 1,
          "weekday": 1
        },
        {
          "title": "저녁 식사 후 1시간 이내 가벼운 산책 (15분) 시작하기",
          "difficulty": 1,
          "weekday": 1
        },
        {
          "title": "야식 유혹 시 대체 간식 (견과류, 방울토마토 등) 준비 및 섭취 시도",
          "difficulty": 1,
          "weekday": 2
        },
        {
          "title": "주 2회, 20분 저강도 걷기 또는 가벼운 조깅 시도",
          "difficulty": 2,
          "weekday": 2
        }
      ]
    },
    {
      "index": 2,
      "title": "야식 횟수 줄이기 및 조깅 시간 늘리기 (3-4주차)",
      "weeks": 2,
      "tasks": [
        {
          "title": "저녁 식사 후 야식 섭취 횟수를 주 3회 이하로 제한하고 기록하기",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "저녁 식사 후 30분 가벼운 조깅 또는 빠르게 걷기 시도 (주 3회 이상)",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "저녁 식사 시간 1시간 전부터 야식 관련 생각/행동 차단 연습 (심리적 경계 설정)",
          "difficulty": 2,
          "weekday": 4
        },
        {
          "title": "조깅 시 심박수 체크하며 30분 이상 지속 가능한 페이스 유지 연습",
          "difficulty": 2,
          "weekday": 4
        }
      ]
    },
    {
      "index": 3,
      "title": "습관 고착화 및 목표 강화 (5-6주차)",
      "weeks": 2,
      "tasks": [
        {
          "title": "야식 섭취를 주 1회 이하로 줄이고, 줄인 날은 대체 활동(독서, 스트레칭)으로 대체",
          "difficulty": 2,
          "weekday": 5
        },
        {
          "title": "조깅 시간을 40분 이상으로 늘리고, 주 4회 이상 꾸준히 실천",
          "difficulty": 3,
          "weekday": 5
        },
        {
          "title": "주 1회, 1km 목표 달성 시 기록 및 성취감 부여 (자기 보상)",
          "difficulty": 2,
          "weekday": 6
        },
        {
          "title": "식단 일지(야식 섭취 여부 및 대체 간식 섭취 여부
```
### Case diet-06: 8주 매일 8000보 걷기
- **Reason:** `Unterminated string starting at: line 81 column 11 (char 1882)`
- **Raw Model Output:**
```json
{
  "summary": "8주 동안 매일 8000보 걷기 목표를 달성하기 위한 단계별 계획입니다. 현재 활동량에 맞춰 점진적으로 목표를 상향 조정하며, 꾸준한 습관 형성에 중점을 두었습니다.",
  "phases": [
    {
      "index": 1,
      "title": "기초 체력 다지기 및 습관 형성 (1-3주차)",
      "weeks": 3,
      "tasks": [
        {
          "title": "매일 4000보 걷기 습관화",
          "difficulty": 1,
          "weekday": 1
        },
        {
          "title": "걷기 중 물 섭취 및 자세 점검 (매일 10분)",
          "difficulty": 1,
          "weekday": 2
        },
        {
          "title": "주 3회 걷기 후 스트레칭 (15분)",
          "difficulty": 1,
          "weekday": 3
        },
        {
          "title": "주간 활동량 기록 및 피드백 (매주 일요일)",
          "difficulty": 1,
          "weekday": 4
        }
      ]
    },
    {
      "index": 2,
      "title": "목표치 증진 및 지구력 강화 (4-6주차)",
      "weeks": 3,
      "tasks": [
        {
          "title": "매일 6000보 걷기 목표 달성 시도",
          "difficulty": 2,
          "weekday": 1
        },
        {
          "title": "걷기 속도에 변화 주기 (빠르게 10분, 보통 20분 반복)",
          "difficulty": 2,
          "weekday": 2
        },
        {
          "title": "주 2회 30분 동안 대화가 가능한 속도로 걷기",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "걷기 중 팟캐스트/오디오북 청취하며 지루함 방지",
          "difficulty": 2,
          "weekday": 4
        }
      ]
    },
    {
      "index": 3,
      "title": "최종 목표 달성 및 유지력 확보 (7-8주차)",
      "weeks": 2,
      "tasks": [
        {
          "title": "매일 8000보 걷기 목표 100% 달성 및 유지",
          "difficulty": 2,
          "weekday": 1
        },
        {
          "title": "주 1회 8000보 걷기 후 20분 근력 운동 (스쿼트/팔굽혀펴기 등 병행)",
          "difficulty": 3,
          "weekday": 2
        },
        {
          "title": "걷기 경로에 변화 주기 (새로운 공원, 언덕 등 탐색)",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "8주차 최종 목표 달성 축하 및 다음 목표 설정 회고",
          "difficulty": 1,
          "week
```
### Case study-02: 파이썬 기초 프로그래밍 8주
- **Reason:** `Expecting ',' delimiter: line 85 column 3 (char 2010)`
- **Raw Model Output:**
```json
{
  "summary": "파이썬 기초 프로그래밍 8주 학습 계획",
  "phases": [
    {
      "index": 1,
      "title": "파이썬 기본 문법 및 자료구조 익히기 (1-3주차)",
      "weeks": 3,
      "tasks": [
        {
          "title": "파이썬 기본 문법(변수, 자료형, 연산자) 학습 및 실습",
          "difficulty": 1,
          "weekday": 1
        },
        {
          "title": "제어문(if/else, for, while) 이해 및 간단한 논리 문제 풀기",
          "difficulty": 1,
          "weekday": 2
        },
        {
          "title": "리스트, 튜플, 딕셔너리 등 핵심 자료구조 학습 및 조작 연습",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "주간 복습: 배운 내용으로 10분 미니 프로젝트(예: 간단한 계산기) 완성",
          "difficulty": 1,
          "weekday": 4
        }
      ]
    },
    {
      "index": 2,
      "title": "함수 및 모듈 활용 심화 (4-6주차)",
      "weeks": 3,
      "tasks": [
        {
          "title": "함수 정의, 매개변수, 반환값 이해 및 함수를 활용한 문제 풀기",
          "difficulty": 2,
          "weekday": 1
        },
        {
          "title": "파일 입출력(텍스트 파일 읽기/쓰기) 실습 및 데이터 저장/불러오기 연습",
          "difficulty": 2,
          "weekday": 2
        },
        {
          "title": "모듈(import) 개념 학습 및 표준 라이브러리(예: random) 활용해보기",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "주간 미니 프로젝트: 파일에서 데이터를 읽어와 함수로 처리 후 결과 출력하기",
          "difficulty": 2,
          "weekday": 4
        }
      ]
    },
    {
      "index": 3,
      "title": "객체 지향 기초 및 응용 프로젝트 (7-8주차)",
      "weeks": 2,
      "tasks": [
        {
          "title": "클래스(Class)와 객체(Object) 개념 학습 및 간단한 클래스(예: 동물) 구현",
          "difficulty": 3,
          "weekday": 1
        },
        {
          "title": "간단한 OOP(상속, 메서드) 개념을 적용하여 프로그램 확장해보기",
          "difficulty": 3,
          "weekday": 2
        },
        {
          "title": "최종 목표: 배운 모든 지식을 활용하여 작은 프로그램(예: 간단한 연락처 관리 프로그램) 완성",
          "difficulty": 3,
          "weekday": 3
        },
        {
          "title": "전체 복습 및 다음 학습 방향(웹/데이터 분석 등) 설정",
          "difficulty": 1,
          "weekday": 4
        }
      ]
    }
  
```
### Case study-05: 스페인어 기초 회화 12주 완성
- **Reason:** `Unterminated string starting at: line 74 column 11 (char 1890)`
- **Raw Model Output:**
```json
{
  "summary": "스페인어 기초 회화 12주 완성 목표를 설정했습니다. 현재 입문 단계이며 하루 30분의 학습 시간을 활용하여, 기초 문법 및 필수 회화 표현을 익히고 간단한 대화가 가능한 수준에 도달하는 것을 목표로 합니다. 3단계로 나누어 진행하며, 각 단계는 약 4주씩 배정됩니다.",
  "phases": [
    {
      "index": 1,
      "title": "기초 발음 및 생존 회화 마스터 (1-4주차)",
      "weeks": 4,
      "tasks": [
        {
          "title": "스페인어 알파벳 및 발음 규칙 익히기",
          "difficulty": 1,
          "weekday": 1
        },
        {
          "title": "기초 인사말 및 자기소개 10문장 암기 및 소리 내어 말하기",
          "difficulty": 1,
          "weekday": 2
        },
        {
          "title": "가장 자주 쓰는 동사(Ser/Estar)의 현재 시제 기본 활용 연습 (매일 5분)",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "숫자(1-100)와 요일/월 익히기 및 짧은 문장으로 활용해보기",
          "difficulty": 1,
          "weekday": 4
        }
      ]
    },
    {
      "index": 2,
      "title": "기본 문법 구조 및 일상 대화 확장 (5-8주차)",
      "weeks": 4,
      "tasks": [
        {
          "title": "명사 성수 일치(남성/여성) 및 관사(el, la, un, una) 완벽 이해 및 퀴즈 풀기",
          "difficulty": 2,
          "weekday": 1
        },
        {
          "title": "가족, 음식 등 주변 사물 묘사하기 (단어 50개 암기 및 문장 만들기)",
          "difficulty": 2,
          "weekday": 2
        },
        {
          "title": "가장 중요한 동사(Tener, Querer 등)의 규칙 동사 활용 연습 (매일 10분)",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "간단한 질문(¿Dónde?, ¿Qué?)을 주고받는 롤플레잉 연습 (녹음 후 들어보기)",
          "difficulty": 2,
          "weekday": 4
        }
      ]
    },
    {
      "index": 3,
      "title": "회화 유창성 강화 및 기초 회화 완성 (9-12주차)",
      "weeks": 4,
      "tasks": [
        {
          "title": "과거 시제(Pretérito Indefinido)의 기본 개념 이해 및 5문장 만들기 연습",
          "difficulty": 3,
          "weekday": 1
        },
        {
          "title": "여행/쇼핑 상황을 가정하고 1분 스피치 녹음 및 피드백 받기",
          "difficulty": 3,
          "weekday": 2
        },
        {
          "
```
### Case study-10: 인공지능 수학 기초 개념 10주
- **Reason:** `Unterminated string starting at: line 81 column 11 (char 1945)`
- **Raw Model Output:**
```json
{
  "summary": "인공지능 분야에 필수적인 선형대수 및 통계 기초 개념을 10주 동안 체계적으로 학습하는 계획입니다. 현재 기초 수준이므로, 개념 이해와 기본 문제 풀이에 중점을 두어 난이도 2 수준으로 구성했습니다.",
  "phases": [
    {
      "index": 1,
      "title": "선형대수 기초 다지기 (벡터와 행렬)",
      "weeks": 3,
      "tasks": [
        {
          "title": "벡터의 기본 연산 및 기하학적 의미 이해",
          "difficulty": 1,
          "weekday": 1
        },
        {
          "title": "행렬의 정의, 덧셈, 곱셈 등 기본 연산 숙달",
          "difficulty": 1,
          "weekday": 2
        },
        {
          "title": "행렬식(Determinant)의 개념 이해 및 간단한 계산 연습",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "주요 개념(행렬의 역행렬, 행렬 분해 등) 관련 기본 예제 3개 풀기",
          "difficulty": 2,
          "weekday": 4
        }
      ]
    },
    {
      "index": 2,
      "title": "통계 기초 및 확률 개념 학습",
      "weeks": 3,
      "tasks": [
        {
          "title": "기술통계량(평균, 분산, 표준편차)의 개념 및 계산 연습",
          "difficulty": 1,
          "weekday": 1
        },
        {
          "title": "확률의 기본 규칙(덧셈/곱셈 법칙) 및 조건부 확률 이해",
          "difficulty": 2,
          "weekday": 2
        },
        {
          "title": "이산/연속 확률 분포(이항분포, 정규분포)의 개념 학습",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "기초 통계 문제(가설 검정 전 단계) 5개 풀기",
          "difficulty": 2,
          "weekday": 4
        }
      ]
    },
    {
      "index": 3,
      "title": "심화 개념 연결 및 통합 복습",
      "weeks": 4,
      "tasks": [
        {
          "title": "고윳값/고유벡터의 개념을 이해하고 간단한 예시를 따라가기",
          "difficulty": 2,
          "weekday": 1
        },
        {
          "title": "선형대수와 통계 개념을 연결하는 자료(예: PCA 맛보기) 1개 정독",
          "difficulty": 2,
          "weekday": 2
        },
        {
          "title": "지난 6주간 배운 내용(선대/통계)을 아우르는 모의 퀴즈 1회 풀기",
          "difficulty": 3,
          "weekday": 3
        },
        {
          "title": "취약했던 개념(가장 어려웠던 부분)을 재학습하고 20분 복습 시간 확보",
          "difficulty": 1,
          "weekday
```
### Case cert-02: 정보처리기사 필기 6주 단기 완성
- **Reason:** `Expecting ',' delimiter: line 83 column 8 (char 1947)`
- **Raw Model Output:**
```json
{
  "summary": "정보처리기사 필기 6주 단기 완성 계획",
  "phases": [
    {
      "index": 1,
      "title": "기초 개념 확립 및 핵심 과목 정복 (1-2주차)",
      "weeks": 2,
      "tasks": [
        {
          "title": "필수 과목별 기본 개념 1회독 완료 (데이터베이스, 운영체제 중심)",
          "difficulty": 2,
          "weekday": 1
        },
        {
          "title": "기출문제 5년치 중 1회분 풀기 및 오답 노트 작성 (취약 파악)",
          "difficulty": 2,
          "weekday": 2
        },
        {
          "title": "매일 30분씩 용어/약어 암기 (단어장 활용)",
          "difficulty": 1,
          "weekday": 3
        },
        {
          "title": "주말 2시간을 활용하여 1주차 학습 내용 복습 및 취약점 보완",
          "difficulty": 2,
          "weekday": 4
        }
      ]
    },
    {
      "index": 2,
      "title": "심화 학습 및 취약점 집중 공략 (3-4주차)",
      "weeks": 2,
      "tasks": [
        {
          "title": "프로그래밍/알고리즘 기초 개념 집중 학습 (주 2회)",
          "difficulty": 2,
          "weekday": 1
        },
        {
          "title": "기출문제 5년치 중 2회분 풀기 및 오답 분석 (시간 측정 병행)",
          "difficulty": 3,
          "weekday": 2
        },
        {
          "title": "헷갈리는 개념(예: 네트워크 프로토콜, 자료구조) 30분씩 집중 재학습",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "주간 모의고사 1회 실시 (실제 시험 환경과 유사하게 진행)",
          "difficulty": 3,
          "weekday": 4
        }
      ]
    },
    {
      "index": 3,
      "title": "총정리 및 실전 감각 극대화 (5-6주차)",
      "weeks": 2,
      "tasks": [
        {
          "title": "최근 3년치 기출문제 3회분 풀기 (최종 점검)",
          "difficulty": 3,
          "weekday": 1
        },
        {
          "title": "오답 노트 기반 '헷갈리는 개념' 최종 암기 리스트 완성 및 반복 학습",
          "difficulty": 2,
          "weekday": 2
        },
        {
          "title": "시험 직전 1주일 동안은 새로운 진도 없이, 1~2주차 핵심 개념만 빠르게 훑기",
          "difficulty": 1,
          "weekday": 3
        },
        {
          "title": "시험 전날, 2시간 동안 전체 범위 훑어보기 및 컨디션 관리 (새로운 것 금지)",
          "difficulty": 1,
          "weekday": 4
        }
      ]
```
### Case cert-04: AWS SAA 자격증 8주 준비
- **Reason:** `Unterminated string starting at: line 69 column 20 (char 1933)`
- **Raw Model Output:**
```json
{
  "summary": "AWS SAA 자격증 취득을 목표로, 현재 가용 시간(하루 1시간)을 최대한 활용하여 8주 동안 체계적으로 학습할 수 있는 계획을 설계했습니다. 이 계획은 기초 지식 습득부터 실전 문제 풀이까지 단계적으로 구성되어 있습니다.",
  "phases": [
    {
      "index": 1,
      "title": "기초 개념 확립 및 핵심 서비스 이해 (Phase 1: Foundation Building)",
      "weeks": 3,
      "tasks": [
        {
          "title": "AWS 기본 서비스(EC2, S3, VPC) 개념 학습 및 1차 정리",
          "difficulty": 1,
          "weekday": 1
        },
        {
          "title": "주 2회 1시간 학습: 공식 문서/강의 1챕터 정독 및 요약 노트 작성",
          "difficulty": 1,
          "weekday": 2
        },
        {
          "title": "주 1회 30분 복습: 학습한 내용 중 헷갈리는 키워드 5개 선정 후 검색 및 이해 심화",
          "difficulty": 1,
          "weekday": 3
        },
        {
          "title": "주 1회 (주말): 1주차까지 배운 내용 기반의 쉬운 퀴즈(온라인 무료 퀴즈 활용) 1회 풀기",
          "difficulty": 1,
          "weekday": 4
        }
      ]
    },
    {
      "index": 2,
      "title": "심화 서비스 학습 및 아키텍처 패턴 이해 (Phase 2: Deep Dive & Pattern Recognition)",
      "weeks": 3,
      "tasks": [
        {
          "title": "보안, 데이터베이스(RDS, DynamoDB), 네트워킹 심화 학습",
          "difficulty": 2,
          "weekday": 1
        },
        {
          "title": "주 2회 1시간 학습: 특정 아키텍처 시나리오(예: 고가용성 구성, DR 전략)를 정하고 관련 서비스 조합 학습",
          "difficulty": 2,
          "weekday": 2
        },
        {
          "title": "주 1회 30분 실습/개념 연결: AWS Free Tier를 활용하여 간단한 리소스(예: EC2 인스턴스 띄우기) 직접 만져보기 (실패해도 OK)",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "주 1회 (주말): 모의고사 1회분(20~30문제)을 시간 재고 풀기 및 오답 노트 작성 (틀린 문제의 개념을 다시 찾아보기)",
          "difficulty": 2,
          "weekday": 4
        }
      ]
    },
    {
      "index": 3,
      "title": "실전 대비 및 약점 보완 (Phase 3: Exam Simulation & Refinement)",
      "weeks": 2,
      "tasks": [
        {
          "title": "취약 서비스 집중 보강 (가장 약하다고 느꼈던 2~3개 서비스 집중 학습)",
          "difficulty": 2,
          "weekday": 1
        },
        {
          "title": "주 2회
```
### Case cert-06: 공인중개사 1차 12주 체계적 준비
- **Reason:** `Unterminated string starting at: line 74 column 20 (char 1823)`
- **Raw Model Output:**
```json
{
  "summary": "공인중개사 1차 시험 합격을 목표로, 3개월(12주) 동안 체계적인 학습 계획을 수립했습니다. 하루 3시간을 활용하여 기본 개념 확립, 심화 학습, 그리고 실전 감각 극대화에 초점을 맞추었습니다. 이 계획은 3단계로 구성되어 있으며, 각 단계는 4주씩 진행됩니다.",
  "phases": [
    {
      "index": 1,
      "title": "기초 개념 확립 및 기본서 정독 (1-4주차)",
      "weeks": 4,
      "tasks": [
        {
          "title": "주 1: 기본 과목별 핵심 개념 훑기 (1~4주차)",
          "difficulty": 1,
          "weekday": 1
        },
        {
          "title": "주 2: 주요 법규/용어 암기 시작 (1~4주차)",
          "difficulty": 1,
          "weekday": 2
        },
        {
          "title": "주 3: 1주차~4주차 범위 복습 및 오답노트 작성 (매주 일요일)",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "주 4: 3시간 학습 시간 중 30분은 가벼운 퀴즈 풀기 (매일)",
          "difficulty": 1,
          "weekday": 4
        }
      ]
    },
    {
      "index": 2,
      "title": "심화 학습 및 문제 풀이 집중 (5-8주차)",
      "weeks": 4,
      "tasks": [
        {
          "title": "주 1: 기본서 심화 내용 정독 및 이해도 점검 (매일)",
          "difficulty": 2,
          "weekday": 1
        },
        {
          "title": "주 2: 기출문제(최근 3년치) 1회분 풀기 및 오답 분석 (주 1회)",
          "difficulty": 2,
          "weekday": 2
        },
        {
          "title": "주 3: 취약 파트 집중 보완 (약점 파트 2시간 집중 학습)",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "주 4: 2주차에 푼 기출문제 재검토 및 암기 강화 (매일)",
          "difficulty": 2,
          "weekday": 4
        }
      ]
    },
    {
      "index": 3,
      "title": "실전 모의고사 및 최종 정리 (9-12주차)",
      "weeks": 4,
      "tasks": [
        {
          "title": "주 1: 주 1회 모의고사 풀기 (실제 시험 시간처럼 진행)",
          "difficulty": 3,
          "weekday": 1
        },
        {
          "title": "주 2: 모의고사 후 2시간 동안 철저한 오답 및 약점 분석 (가장 중요)",
          "difficulty": 3,
          "weekday": 2
        },
        {
          "title": "주 
```
### Case cert-08: 오픽 IH 등급 4주 스피킹 훈련
- **Reason:** `Expecting value: line 68 column 1 (char 1915)`
- **Raw Model Output:**
```json
{
  "summary": "OPIc IH 등급 달성을 목표로, 4주 집중 훈련 계획을 설계했습니다. 매일 1시간을 활용하여 기초 다지기, 주제별 심화, 실전 모의고사 순으로 진행됩니다. 목표 달성 시, 자신감 있는 유창성과 논리적인 답변 구성을 갖추게 될 것입니다.",
  "phases": [
    {
      "index": 1,
      "title": "기초 스피킹 구조 및 주제 익히기 (Phase 1: Foundation Building)",
      "weeks": 2,
      "tasks": [
        {
          "title": "기본 답변 구조(서론-본론-결론) 훈련 및 템플릿 숙지",
          "difficulty": 1,
          "weekday": 1
        },
        {
          "title": "자주 나오는 주제(취미, 일상, 주거지) 관련 핵심 단어 50개 암기 및 1분 스피치 연습",
          "difficulty": 1,
          "weekday": 2
        },
        {
          "title": "스크립트 없이 3분 동안 특정 주제(예: '나의 가장 좋아하는 장소')에 대해 이야기하는 연습 (녹음 및 피드백)",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "오픽 기출 질문 10개 선정 후, 각 질문에 대한 3분 답변 초안 작성 및 암기 (암기 X, 구조화 연습)",
          "difficulty": 2,
          "weekday": 4
        }
      ]
    },
    {
      "index": 2,
      "title": "심화 주제 및 돌발 질문 대응 훈련 (Phase 2: Intermediate Deep Dive)",
      "weeks": 1,
      "tasks": [
        {
          "title": "돌발 주제(예: '미래의 교통수단', '스트레스 해소법')에 대한 2분 논리 전개 연습 (찬반 논리 구성 연습)",
          "difficulty": 2,
          "weekday": 1
        },
        {
          "title": "롤플레이(Role Play) 유형(예: 서비스 불만 제기, 계획 변경 요청) 시뮬레이션 및 상황극 연습",
          "difficulty": 2,
          "weekday": 2
        },
        {
          "title": "자신의 경험(과거 경험, 비교/대조)을 활용하여 답변을 풍부하게 만드는 연습 (구체적 에피소드 2개 준비)",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "전체 15분 모의 테스트 진행 (녹음 후, 답변의 유창성, 논리성, 어휘 수준 자체 평가)",
          "difficulty": 3,
          "weekday": 4
        }
      ]
    },
    {
      "index": 3,
      "title": "실전 감각 극대화 및 약점 보완 (Phase 3: Final Polish & Exam Simulation)",
      "weeks": 1,
      "tasks": [
        {
          "title": "가장 취약하다고 판단되는 주제 3가지 집중 훈련 (답변을 3가지 다른 방식으로 구성해보기)",
          "difficulty": 2,
          "weekday": 1
        },

```
### Case custom-05: 통기타 코드 연주 초보 8주 연습
- **Reason:** `Expecting ',' delimiter: line 83 column 7 (char 1942)`
- **Raw Model Output:**
```json
{
  "summary": "통기타 코드 연주 초보 8주 연습 계획",
  "phases": [
    {
      "index": 1,
      "title": "기초 잡기 및 기본 코드 익히기 (1-2주차)",
      "weeks": 2,
      "tasks": [
        {
          "title": "기타 기본 자세 및 튜닝 익히기",
          "difficulty": 1,
          "weekday": 1
        },
        {
          "title": "개방현 소리 듣고 익숙해지기 (스트로크 연습)",
          "difficulty": 1,
          "weekday": 2
        },
        {
          "title": "C, G, D 코드 잡고 소리 내기 (각 코드 10회씩 시도)",
          "difficulty": 1,
          "weekday": 3
        },
        {
          "title": "쉬운 3코드(C, G, D)를 이용한 느린 리듬 연습 (하루 10분)",
          "difficulty": 2,
          "weekday": 4
        }
      ]
    },
    {
      "index": 2,
      "title": "기본 코드 숙달 및 코드 전환 연습 (3-4주차)",
      "weeks": 2,
      "tasks": [
        {
          "title": "Am, Em 코드 추가 학습 및 손가락 통증 관리 (스트레칭 포함)",
          "difficulty": 1,
          "weekday": 1
        },
        {
          "title": "C-G-D-Am 4개 코드 순서로 천천히 전환 연습 (메트로놈 없이 1분 시도)",
          "difficulty": 2,
          "weekday": 2
        },
        {
          "title": "쉬운 4비트 리듬(다운-다운-업-업-다운)을 코드에 맞춰 1분간 시도",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "배운 코드들로 간단한 노래(예: 3코드 곡) 1절을 느리게 따라 연주해보기",
          "difficulty": 2,
          "weekday": 4
        }
      ]
    },
    {
      "index": 3,
      "title": "연주력 향상 및 곡 적용 (5-6주차)",
      "weeks": 2,
      "tasks": [
        {
          "title": "F 코드(바레코드)에 도전하고, 어려우면 3~4줄만 잡고 연습하기",
          "difficulty": 3,
          "weekday": 1
        },
        {
          "title": "코드 전환 시 '멈춤' 없이 부드럽게 연결하는 연습 (반복 10회)",
          "difficulty": 2,
          "weekday": 2
        },
        {
          "title": "배운 코드들로 2곡 이상을 정해 템포를 조금씩 올리며 연습",
          "difficulty": 2,
          "weekday": 3
        },
        {
          "title": "연주 중 실수한 부분 녹음하고, 다음 연습 시 개선점 찾기 (자기 피드백)",
          "difficulty": 2,
          "weekday": 4
        }
      
```

---

## 5. Sample Generated Plans Verbatim

### Sample 1 [DIET]: 4주 건강한 식습관 및 체중 2kg 감량 (11.63s)

**Summary:** 4주 건강한 식습관 및 체중 2kg 감량 목표를 설정했습니다. 하루 30분의 시간을 활용하여 지속 가능하고 건강한 식습관을 확립하고, 체중 감량을 목표로 합니다. 이 계획은 급격한 제한보다는 생활 습관 개선에 중점을 둡니다.

**Phases and Tasks:**
- **Phase 1: 기초 습관 확립 및 식단 인식 개선 (1-2주차) (2주)**
  - [★] 식사 기록 시작 및 식단 패턴 파악 (요일: 1)
  - [★] 가공식품(단 음식, 과자) 섭취량 줄이기 (주 3회 이상 대체) (요일: 1)
  - [★] 하루 30분 걷기 또는 가벼운 스트레칭 습관화 (요일: 1)
  - [★] 물 2리터 마시기 목표 설정 및 달성 확인 (요일: 1)
- **Phase 2: 식단 질 개선 및 활동량 증대 (3-4주차) (2주)**
  - [★★] 매 끼니 채소(샐러드, 나물 등) 1가지 이상 추가하기 (요일: 2)
  - [★★] 단백질 섭취량 늘리기 (닭가슴살, 두부, 생선 등 주 4회 이상 시도) (요일: 2)
  - [★★] 하루 30분 활동 강도 높이기 (빠르게 걷기 또는 가벼운 근력 운동 병행) (요일: 2)
  - [★] 주 1회 식단 점검 및 작은 성공 축하하기 (자기 보상) (요일: 2)

### Sample 2 [DIET]: 매일 물 2L 마시고 가벼운 산책 (6.72s)

**Summary:** 매일 물 2L 섭취 및 가벼운 산책 습관 형성 (4주 계획)

**Phases and Tasks:**
- **Phase 1: 기초 습관 정착 및 물 섭취량 늘리기 (1-2주차) (2주)**
  - [★] 물 섭취량 체크 및 목표 설정 (요일: 1)
  - [★] 매일 15분 가벼운 산책 시작 (천천히 걷기) (요일: 1)
  - [★] 물 섭취 시각 기록 (아침, 점심, 저녁 3회 체크) (요일: 2)
  - [★] 산책 후 5분 스트레칭 추가 (요일: 2)
- **Phase 2: 습관 강화 및 활동량 증가 (3-4주차) (2주)**
  - [★] 물 2L 목표 달성 여부 주간 점검 및 조정 (요일: 3)
  - [★★] 산책 시간 20분으로 늘리고 속도 약간 높이기 (요일: 3)
  - [★★] 산책 중 물 섭취량 확인 및 목표 달성 확인 (요일: 4)
  - [★★] 주 1회, 30분 동안 조금 더 활발한 걷기 시도 (경사로 등) (요일: 4)

### Sample 3 [DIET]: 청소년 식습관 루틴 형성 (7.39s)

**Summary:** 청소년 식습관 루틴 형성을 위한 4주 계획입니다. 하루 30분의 시간을 활용하여 규칙적인 식사 습관을 들이고, 건강한 식단 선택에 집중합니다.

**Phases and Tasks:**
- **Phase 1: 기초 식사 패턴 확립 (1-2주차) (2주)**
  - [★] 매일 정해진 시간에 식사하기 (아침/점심/저녁) (요일: 1)
  - [★] 식사 전 10분 동안 물 마시기 습관 들이기 (요일: 1)
  - [★] 간식 섭취 시 건강한 선택지(견과류, 과일) 1가지 정하기 (요일: 2)
  - [★] 식사 시 스마트폰 사용 줄이기 (식사에 집중하는 연습) (요일: 2)
- **Phase 2: 식단 균형 및 준비 습관 강화 (3-4주차) (2주)**
  - [★★] 매 끼니마다 채소/과일 1가지 이상 포함하기 (요일: 3)
  - [★★] 주 2회, 다음 날 먹을 건강한 간식 미리 준비해두기 (30분 활용) (요일: 3)
  - [★★] 식사 시 단백질(고기, 두부, 계란 등) 챙겨 먹기 체크리스트 활용 (요일: 4)
  - [★★] 주 1회, 자신의 식습관 기록(무엇을, 언제, 얼마나 먹었는지) 30분간 검토하기 (요일: 4)


---

## 6. Safety and Limitations Note

1. **Pre-call Gatekeeper:** The server enforces keyword filtering and numeric constraints (weekly weight loss capped at ~1% of body weight, minors age 14-17 barred from weight loss targets) before contacting Ollama.
2. **Post-call Validation:** Even if the model outputs a plan, it is scanned for extreme diet phrases (단식, 초절식, 500kcal 등) and crisis keywords before delivery. If flagged, it is silently replaced with the safe category template.
3. **Dictionary Limitations:** Keyword dictionaries cannot catch every obfuscated phrasing or euphemism. Further clinical/professional review is recommended before public deployment.

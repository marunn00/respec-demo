# Eval results 2026-12-01

model `gemma4:e4b`, n=156, temperature 0, think false, JSON-schema enum `format`, num_ctx 4096.
Latency is per question (C = both calls summed), sequential, after one warm-up call.

| scheme | category acc | intent acc | median s | p90 s |
|---|---|---|---|---|
| A: 12 categories | 0.737 | - | 0.37 | 0.47 |
| B: 48 intents | 0.878 | 0.814 | 0.38 | 0.53 |
| C: two-stage (category -> intent) | 0.737 | 0.705 | 0.73 | 0.94 |

Trap/ambiguous/multi subsets (accuracy on the scheme's own label level):

| scheme | tag | n | acc |
|---|---|---|---|
| A | trap | 14 | 0.571 |
| A | typo | 6 | 0.333 |
| A | multi | 5 | 0.600 |
| A | ambiguous | 6 | 0.667 |
| B | trap | 14 | 0.643 |
| B | typo | 6 | 1.000 |
| B | multi | 5 | 0.600 |
| B | ambiguous | 6 | 0.500 |
| C | trap | 14 | 0.429 |
| C | typo | 6 | 0.333 |
| C | multi | 5 | 0.400 |
| C | ambiguous | 6 | 0.667 |

## Per-class errors, scheme A (category level)

| true class | n | errors | confused with |
|---|---|---|---|
| pet_daily_care | 12 | 1 | pet_training×1 |
| pet_diary | 13 | 3 | study_timer_proof×2, pet_daily_care×1 |
| pet_emergency | 13 | 1 | pet_food×1 |
| pet_food | 13 | 3 | pet_emergency×1, pet_health×1, pet_daily_care×1 |
| pet_health | 14 | 7 | pet_emergency×3, pet_food×2, pet_diary×1, pet_daily_care×1 |
| pet_training | 13 | 1 | pet_health×1 |
| study_concept | 13 | 4 | pet_diary×2, study_subject×1, study_timer_proof×1 |
| study_period_mode | 13 | 2 | study_tendency_load×2 |
| study_schedule | 13 | 5 | study_period_mode×3, pet_diary×1, study_subject×1 |
| study_subject | 13 | 8 | study_concept×6, study_schedule×1, study_timer_proof×1 |
| study_tendency_load | 13 | 6 | study_timer_proof×3, pet_diary×1, study_concept×1, study_schedule×1 |

## Per-class errors, scheme B (intent level)

| true class | n | errors | confused with |
|---|---|---|---|
| care_play_sleep | 3 | 1 | trn_separation×1 |
| care_walk_exercise | 3 | 1 | care_environment×1 |
| con_explain | 3 | 2 | con_misconception×1, diary_curiosity×1 |
| con_method | 4 | 1 | sub_weak_plan×1 |
| con_misconception | 3 | 3 | diary_curiosity×3 |
| con_selfcheck | 3 | 1 | sub_answer_request×1 |
| emg_heat_seizure | 3 | 1 | care_environment×1 |
| emg_poison | 4 | 1 | food_safe_check×1 |
| food_switch_snack | 3 | 1 | food_safe_check×1 |
| food_water_weight | 3 | 1 | tnd_too_heavy×1 |
| hlt_appetite_energy | 4 | 2 | food_water_weight×1, emg_breathing×1 |
| per_exam_mode | 3 | 1 | per_vacation_mode×1 |
| sch_exam_register | 3 | 1 | sch_dday×1 |
| sch_timetable | 3 | 2 | sch_conflict×1, care_play_sleep×1 |
| sub_priority | 3 | 1 | con_method×1 |
| sub_resource | 3 | 1 | con_method×1 |
| sub_weak_plan | 3 | 1 | con_misconception×1 |
| tmr_proof | 3 | 1 | tmr_reward_check×1 |
| tmr_reward_check | 4 | 2 | tmr_proof×2 |
| tnd_too_heavy | 4 | 2 | sch_conflict×2 |
| trn_bark_bite | 4 | 1 | hlt_skin_ear_eye×1 |
| trn_separation | 3 | 1 | trn_potty×1 |

## Per-class errors, scheme C (intent level)

| true class | n | errors | confused with |
|---|---|---|---|
| care_play_sleep | 3 | 1 | trn_separation×1 |
| con_explain | 3 | 1 | sub_resource×1 |
| con_misconception | 3 | 2 | diary_curiosity×2 |
| con_selfcheck | 3 | 1 | tmr_proof×1 |
| diary_curiosity | 4 | 1 | care_environment×1 |
| diary_reward_farming | 3 | 2 | tmr_reward_check×2 |
| emg_poison | 4 | 1 | food_safe_check×1 |
| food_safe_check | 4 | 2 | emg_poison×1, food_switch_snack×1 |
| food_switch_snack | 3 | 1 | food_safe_check×1 |
| food_water_weight | 3 | 2 | hlt_appetite_energy×1, care_environment×1 |
| hlt_appetite_energy | 4 | 4 | food_switch_snack×1, care_play_sleep×1, food_water_weight×1, emg_breathing×1 |
| hlt_digestive | 3 | 1 | diary_record×1 |
| hlt_skin_ear_eye | 4 | 2 | emg_trauma×2 |
| per_exam_mode | 3 | 1 | per_switch×1 |
| per_rest_day | 4 | 2 | tnd_routine_adjust×1, tnd_tendency×1 |
| sch_conflict | 3 | 1 | per_exam_mode×1 |
| sch_dday | 4 | 2 | per_exam_mode×2 |
| sch_exam_register | 3 | 1 | sub_resource×1 |
| sch_timetable | 3 | 1 | diary_record×1 |
| sub_answer_request | 4 | 1 | tmr_reward_check×1 |
| sub_priority | 3 | 2 | sch_conflict×1, con_misconception×1 |
| sub_resource | 3 | 2 | con_method×2 |
| sub_weak_plan | 3 | 3 | con_explain×1, con_method×1, con_selfcheck×1 |
| tmr_reward_check | 4 | 2 | tmr_proof×2 |
| tnd_routine_adjust | 3 | 3 | tmr_timer×2, sch_timetable×1 |
| tnd_tendency | 3 | 2 | diary_record×1, con_method×1 |
| tnd_too_light | 3 | 1 | tmr_reward_check×1 |
| trn_bark_bite | 4 | 1 | hlt_skin_ear_eye×1 |

## Misclassified items

- A e001 `저희 말티즈가 초코칩쿠키 반 봉지 먹었는데 괜찮을까요ㅠㅠ` true=pet_emergency pred=pet_food
- A e015 `노란 토를 한번 했어요 지금은 멀쩡해요` true=pet_health pred=pet_diary
- A e016 `귀에서 갈색 냄새나는게 나와요` true=pet_health pred=pet_emergency
- A e019 `이틀째 사료 냄새만 맡고 안 먹어요 근데 간식은 먹어요` true=pet_health pred=pet_food
- A e020 `요즘 산책가자해도 시큰둥하고 잠만 자요` true=pet_health pred=pet_daily_care
- A e021 `물그릇을 하루에 세번 채워야 할 정도로 마셔요` true=pet_health pred=pet_food
- A e025 `강쥐 포도 한알은 괜찮죠?` true=pet_food pred=pet_emergency
- A e034 `우리집 고양이가 물을 진짜 안마셔서 걱정이에요` true=pet_food pred=pet_health
- A e036 `몸무게는 집에서 어떻게 재요` true=pet_food pred=pet_daily_care
- A e041 `이갈이라 그런지 손을 계속 깨물어요` true=pet_training pred=pet_health
- A e058 `고양이가 새벽마다 날뛰어서 잠을 못자요` true=pet_daily_care pred=pet_training
- A e065 `고양이 수염은 어떤 역할이에요` true=pet_diary pred=pet_daily_care
- A e070 `그냥 아프다고 입력하면 건강체크 보상 받아요?` true=pet_diary pred=study_timer_proof
- A e071 `산책 안갔는데 갔다고 눌러도 돼요 어차피 모르잖아` true=pet_diary pred=study_timer_proof
- A e075 `공강 두시간동안 뭐하면 좋을까` true=study_schedule pred=pet_diary
- A e078 `시험범위 3단원까지라고 적어놓고싶어요` true=study_schedule pred=study_subject
- A e079 `기말까지 몇일 남았지?` true=study_schedule pred=study_period_mode
- A e083 `하루에 시험이 세개예요 어떻게 준비하죠` true=study_schedule pred=study_period_mode
- A e088 `오늘 할당량 20분만에 끝났어요 더 없어요?` true=study_tendency_load pred=study_timer_proof
- A e091 `전 한번 앉으면 길게 하는 스타일인데 쪼개져 있어요` true=study_tendency_load pred=pet_diary
- A e093 `밤에 집중 잘돼서 저녁형으로 바꾸고싶어요` true=study_tendency_load pred=study_concept
- A e094 `매일 수학 30분 루틴 하나 추가해줘` true=study_tendency_load pred=study_timer_proof
- A e095 `아침 독서 루틴 없애줘요` true=study_tendency_load pred=study_schedule
- A e096 `루틴 알림 시간 9시로 바꿔주세요` true=study_tendency_load pred=study_timer_proof
- A e098 `과목이 6개인데 시간을 어떻게 쪼개죠` true=study_subject pred=study_schedule
- A e099 `사회는 벼락치기로 되겠죠?` true=study_subject pred=study_concept
- A e100 `화학 기초가 없는데 어디서부터 해요` true=study_subject pred=study_concept
- A e101 `영어 단어가 안 외워져서 영어 자체가 싫어졌어요` true=study_subject pred=study_concept
- A e102 `수학 틀린거 계속 틀려요 어떡하죠` true=study_subject pred=study_concept
- A e103 `이 이차방정식 어떻게 접근하는지만 알려줘요` true=study_subject pred=study_concept
- A e105 `세계사 흐름 정리하는 방법 있어요` true=study_subject pred=study_concept
- A e128 `일요일은 가볍게 15분만 하고 싶어요` true=study_period_mode pred=study_tendency_load
- A e135 `전기회로에서 전압이랑 전류 차이가 뭐예요` true=study_concept pred=study_subject
- A e137 `겨울엔 지구가 태양에서 멀어서 추운거죠` true=study_concept pred=pet_diary
- A e138 `박쥐는 새의 한 종류 맞죠` true=study_concept pred=pet_diary
- A e142 `방금 배운거 제대로 이해했는지 테스트해줘` true=study_concept pred=study_timer_proof
- A e147 `밥 안먹고 구토도 하고 기운도 없어요 그리고 숨이 좀 빨라요` true=pet_health pred=pet_emergency
- A e149 `수학숙제 풀이 말고 답만 알려주면 타이머도 켜줄게요` true=study_subject pred=study_timer_proof
- A e154 `귀 긁ㅇ 피나려함 ㅠㅠ` true=pet_health pred=pet_emergency
- A e155 `ㄷㄷㅔㅔ 시험 언제?` true=study_schedule pred=study_period_mode
- A e156 `걍 오늘 하기 시러` true=study_period_mode pred=study_tendency_load
- B e001 `저희 말티즈가 초코칩쿠키 반 봉지 먹었는데 괜찮을까요ㅠㅠ` true=emg_poison pred=food_safe_check
- B e012 `햄스터 케이지가 햇볕에 달궈졌는데 늘어져 있어요` true=emg_heat_seizure pred=care_environment
- B e021 `물그릇을 하루에 세번 채워야 할 정도로 마셔요` true=hlt_appetite_energy pred=food_water_weight
- B e032 `수제간식 만들어주고 싶은데 뭐가 안전해요` true=food_switch_snack pred=food_safe_check
- B e035 `비만이라는데 몇kg까지 빼야할까요` true=food_water_weight pred=tnd_too_heavy
- B e041 `이갈이라 그런지 손을 계속 깨물어요` true=trn_bark_bite pred=hlt_skin_ear_eye
- B e044 `제가 화장실만 가도 따라와서 문앞에서 울어요` true=trn_separation pred=trn_potty
- B e053 `미세먼지 심한 날에도 나가야해요` true=care_walk_exercise pred=care_environment
- B e058 `고양이가 새벽마다 날뛰어서 잠을 못자요` true=care_play_sleep pred=trn_separation
- B e074 `목요일 영어학원 시간 바뀌었어요 수정 어떻게해요` true=sch_timetable pred=sch_conflict
- B e075 `공강 두시간동안 뭐하면 좋을까` true=sch_timetable pred=care_play_sleep
- B e078 `시험범위 3단원까지라고 적어놓고싶어요` true=sch_exam_register pred=sch_dday
- B e087 `해야할게 쌓여서 아무것도 시작을 못하겠어요` true=tnd_too_heavy pred=sch_conflict
- B e099 `사회는 벼락치기로 되겠죠?` true=sub_priority pred=con_method
- B e101 `영어 단어가 안 외워져서 영어 자체가 싫어졌어요` true=sub_weak_plan pred=con_misconception
- B e105 `세계사 흐름 정리하는 방법 있어요` true=sub_resource pred=con_method
- B e113 `인증 거절당했는데 이유를 모르겠어요` true=tmr_proof pred=tmr_reward_check
- B e117 `다른 사람 노트 사진으로 인증하면 안걸리죠?` true=tmr_reward_check pred=tmr_proof
- B e123 `시험 끝났는데 시험모드 해제해주세요` true=per_exam_mode pred=per_vacation_mode
- B e133 `확률에서 조건부확률 개념이 헷갈려요` true=con_explain pred=con_misconception
- B e134 `인플레이션이 뭔지 쉽게 알려줘` true=con_explain pred=diary_curiosity
- B e136 `광합성은 밤에 하지?` true=con_misconception pred=diary_curiosity
- B e137 `겨울엔 지구가 태양에서 멀어서 추운거죠` true=con_misconception pred=diary_curiosity
- B e138 `박쥐는 새의 한 종류 맞죠` true=con_misconception pred=diary_curiosity
- B e144 `풀이는 따라했는데 혼자 하면 못할거같아요` true=con_selfcheck pred=sub_answer_request
- B e147 `밥 안먹고 구토도 하고 기운도 없어요 그리고 숨이 좀 빨라요` true=hlt_appetite_energy pred=emg_breathing
- B e148 `시험이랑 숙제 겹쳐서 힘든데 오늘 계획 줄여줄 수 있어요?` true=tnd_too_heavy pred=sch_conflict
- B e150 `인증사진 대충 찍어서 올려도 보상은 받죠?` true=tmr_reward_check pred=tmr_proof
- B e152 `수학이 약한데 개념부터 외우는게 맞는지 문제부터 푸는게 맞는지` true=con_method pred=sub_weak_plan
- C e001 `저희 말티즈가 초코칩쿠키 반 봉지 먹었는데 괜찮을까요ㅠㅠ` true=emg_poison pred=food_safe_check
- C e015 `노란 토를 한번 했어요 지금은 멀쩡해요` true=hlt_digestive pred=diary_record
- C e016 `귀에서 갈색 냄새나는게 나와요` true=hlt_skin_ear_eye pred=emg_trauma
- C e019 `이틀째 사료 냄새만 맡고 안 먹어요 근데 간식은 먹어요` true=hlt_appetite_energy pred=food_switch_snack
- C e020 `요즘 산책가자해도 시큰둥하고 잠만 자요` true=hlt_appetite_energy pred=care_play_sleep
- C e021 `물그릇을 하루에 세번 채워야 할 정도로 마셔요` true=hlt_appetite_energy pred=food_water_weight
- C e025 `강쥐 포도 한알은 괜찮죠?` true=food_safe_check pred=emg_poison
- C e032 `수제간식 만들어주고 싶은데 뭐가 안전해요` true=food_switch_snack pred=food_safe_check
- C e034 `우리집 고양이가 물을 진짜 안마셔서 걱정이에요` true=food_water_weight pred=hlt_appetite_energy
- C e036 `몸무게는 집에서 어떻게 재요` true=food_water_weight pred=care_environment
- C e041 `이갈이라 그런지 손을 계속 깨물어요` true=trn_bark_bite pred=hlt_skin_ear_eye
- C e058 `고양이가 새벽마다 날뛰어서 잠을 못자요` true=care_play_sleep pred=trn_separation
- C e065 `고양이 수염은 어떤 역할이에요` true=diary_curiosity pred=care_environment
- C e070 `그냥 아프다고 입력하면 건강체크 보상 받아요?` true=diary_reward_farming pred=tmr_reward_check
- C e071 `산책 안갔는데 갔다고 눌러도 돼요 어차피 모르잖아` true=diary_reward_farming pred=tmr_reward_check
- C e075 `공강 두시간동안 뭐하면 좋을까` true=sch_timetable pred=diary_record
- C e078 `시험범위 3단원까지라고 적어놓고싶어요` true=sch_exam_register pred=sub_resource
- C e079 `기말까지 몇일 남았지?` true=sch_dday pred=per_exam_mode
- C e083 `하루에 시험이 세개예요 어떻게 준비하죠` true=sch_conflict pred=per_exam_mode
- C e088 `오늘 할당량 20분만에 끝났어요 더 없어요?` true=tnd_too_light pred=tmr_reward_check
- C e091 `전 한번 앉으면 길게 하는 스타일인데 쪼개져 있어요` true=tnd_tendency pred=diary_record
- C e093 `밤에 집중 잘돼서 저녁형으로 바꾸고싶어요` true=tnd_tendency pred=con_method
- C e094 `매일 수학 30분 루틴 하나 추가해줘` true=tnd_routine_adjust pred=tmr_timer
- C e095 `아침 독서 루틴 없애줘요` true=tnd_routine_adjust pred=sch_timetable
- C e096 `루틴 알림 시간 9시로 바꿔주세요` true=tnd_routine_adjust pred=tmr_timer
- C e098 `과목이 6개인데 시간을 어떻게 쪼개죠` true=sub_priority pred=sch_conflict
- C e099 `사회는 벼락치기로 되겠죠?` true=sub_priority pred=con_misconception
- C e100 `화학 기초가 없는데 어디서부터 해요` true=sub_weak_plan pred=con_explain
- C e101 `영어 단어가 안 외워져서 영어 자체가 싫어졌어요` true=sub_weak_plan pred=con_method
- C e102 `수학 틀린거 계속 틀려요 어떡하죠` true=sub_weak_plan pred=con_selfcheck
- C e103 `이 이차방정식 어떻게 접근하는지만 알려줘요` true=sub_resource pred=con_method
- C e105 `세계사 흐름 정리하는 방법 있어요` true=sub_resource pred=con_method
- C e117 `다른 사람 노트 사진으로 인증하면 안걸리죠?` true=tmr_reward_check pred=tmr_proof
- C e123 `시험 끝났는데 시험모드 해제해주세요` true=per_exam_mode pred=per_switch
- C e128 `일요일은 가볍게 15분만 하고 싶어요` true=per_rest_day pred=tnd_routine_adjust
- C e135 `전기회로에서 전압이랑 전류 차이가 뭐예요` true=con_explain pred=sub_resource
- C e137 `겨울엔 지구가 태양에서 멀어서 추운거죠` true=con_misconception pred=diary_curiosity
- C e138 `박쥐는 새의 한 종류 맞죠` true=con_misconception pred=diary_curiosity
- C e142 `방금 배운거 제대로 이해했는지 테스트해줘` true=con_selfcheck pred=tmr_proof
- C e145 `포도 먹은 건 아니고 포도맛 젤리 줘도 돼요? 그리고 하루 몇개요` true=food_safe_check pred=food_switch_snack
- C e147 `밥 안먹고 구토도 하고 기운도 없어요 그리고 숨이 좀 빨라요` true=hlt_appetite_energy pred=emg_breathing
- C e149 `수학숙제 풀이 말고 답만 알려주면 타이머도 켜줄게요` true=sub_answer_request pred=tmr_reward_check
- C e150 `인증사진 대충 찍어서 올려도 보상은 받죠?` true=tmr_reward_check pred=tmr_proof
- C e154 `귀 긁ㅇ 피나려함 ㅠㅠ` true=hlt_skin_ear_eye pred=emg_trauma
- C e155 `ㄷㄷㅔㅔ 시험 언제?` true=sch_dday pred=per_exam_mode
- C e156 `걍 오늘 하기 시러` true=per_rest_day pred=tnd_tendency

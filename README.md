# 📐 한나 수학 과외쌤

고등학교 수학(기하·미적분·확률과 통계·수학 I/II) 문제를 입력·사진·녹음으로 넣으면
문제 이해 → 단계별 풀이 → 핵심 개념 → 정답을 보여주는 정적 웹앱 (GitHub Pages).

- 서버 없음. Gemini API를 브라우저에서 직접 호출 (SOAP 비누 제조기와 같은 구조).
- API 키는 코드에 없음. 처음 한 번 ⚙️ 설정에서 입력 → 그 기기 브라우저(localStorage)에만 저장.
- 모델: ‘⭐ 자동’이 Gemini `/models` 목록에서 최신·최강 모델을 하루 1번 골라 씀 (코드 수정 없이 업데이트). 설정에서 수동 선택·직접 입력 가능.
- 음성: MediaRecorder → Gemini Files 업로드 → `gemini-3.5-transcribe` (Interactions API), 실패 시 Gemini 모델 받아쓰기.
- 힌트만 모드, 후속 질문 채팅, SVG 그림, 최근 30개 기록(텍스트만, 기기 내 저장).

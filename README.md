# 🍖 구르메 파티 로그 (misic)

> **"잡아먹고, 요리하고, 팔아서 동료를 모아라!"**  
> 밝고 유쾌한 판타지 미식 세계를 무대로, 1인 헌터에서 시작해 최대 5인 파티를 꾸려 200층(클래식)과 무한 모드에 도전하는 **2D 실시간 자동전투 × 식재료 경제 × 연쇄 계승 로그라이크** 프로토타입입니다.

---

## 🎮 실행 방법

1. 저장소를 클론하거나 내려받습니다.
2. 별도의 빌드 서버 없이 브라우저에서 `index.html` 파일을 직접 열면 즉시 플레이할 수 있습니다.

---

## 📁 현재 파일 구조

- [`index.html`](index.html) — 메인 게임 레이아웃 (상단 2D 전장 뷰포트 + 하단 슬롯바운드식 탭형 커맨드 덱 & 모달)
- [`style.css`](style.css) — UI 테마, 전장/카드/그리드/도감/풀코스 스타일시트
- [`game.js`](game.js) — 실시간 이동·사거리 오토배틀 엔진, 바닥 드랍 물리, 8칸 스택 가방, 요리·상점·연쇄 계승·이벤트·세이브 로직
- [`docs/GDD.md`](docs/GDD.md) — 확정된 핵심 게임 기획서(GDD) 및 향후 리팩토링/리브랜딩 로드맵
- [`docs/COLLAB_PROTOCOL.md`](docs/COLLAB_PROTOCOL.md) — Antigravity × dot(Codex) 듀얼 에이전트 GitHub 협업 프로토콜
- [`docs/dot-feedback/INDEX.md`](docs/dot-feedback/INDEX.md) — `dot` 자율 피드백 요약 원장 (토큰 최소화 인덱스)

---

## 🤝 멀티 에이전트(Antigravity + dot) 협업 워크플로우

- **상세 규칙:** [`docs/COLLAB_PROTOCOL.md`](docs/COLLAB_PROTOCOL.md)
- **`main` 브랜치:** Antigravity가 사용자 확인 후 소스 코드를 반영합니다. (`dot`은 `docs/dot-feedback/**` 문서만 푸시 가능)
- **`dot/fb-XXX-*` 브랜치:** `dot`이 피드백 개선안을 실제 코드 프로토타입으로 구현하는 전용 브랜치입니다.
- **기획 기준 공유:** 모든 시스템 변경은 [`docs/GDD.md`](docs/GDD.md)에 명시된 핵심 루프와 역할 분담(생재료=스탯, 완성요리=증강, 상한음식=저주 슬롯)을 기준으로 맞춥니다.

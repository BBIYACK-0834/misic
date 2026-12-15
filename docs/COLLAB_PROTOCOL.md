# 🤝 Antigravity × dot (Codex) 협업 프로토콜

이 문서는 **Antigravity(사용자 소통·메인 통합 담당)**와 **`dot`(자율 리서치·비평·프로토타입 담당)**이 GitHub(`https://github.com/BBIYACK-0834/misic.git`)를 통해 최소 토큰으로 충돌 없이 협업하기 위한 규칙입니다.

---

## 1. 브랜치 & 파일 권한 규칙 (절대 준수)

| 대상 | `Antigravity` (메인 통합자) | `dot` (자율 피드백 & 프로토타이퍼) |
| :--- | :--- | :--- |
| **`main` 소스 코드** (`index.html`, `style.css`, `game.js`, `src/`, `docs/GDD.md`) | 사용자 승인 후 직접 수정·통합·푸시 | **수정/푸시 절대 금지 (Read-Only)** |
| **`main` 피드백 문서** (`docs/dot-feedback/**`) | 상태(`Status`) 갱신 (`REVIEWING` / `APPROVED` / `PARTIAL` / `REJECTED`) | **작성·갱신·푸시 허용 (유일하게 `main`에 올릴 수 있는 경로)** |
| **구현 브랜치** (`dot/fb-XXX-<short-slug>`) | 필요한 코드만 `cherry-pick` 또는 선택 병합 | **모든 코드 프로토타입은 반드시 이 브랜치에만 작성·푸시** |

### `dot`의 `main` 푸시 전 필수 가드레일
`dot`은 `main`에 피드백 문서를 올리기 전 반드시 아래 순서를 지켜야 합니다:
1. `git pull --rebase origin main`으로 최신 `main` 반영
2. `git diff --cached --name-only` 실행 시 **오직 `docs/dot-feedback/**` 경로만** 스테이징되어 있는지 확인 (다른 파일이 하나라도 섞이면 푸시 중단)

---

## 2. 토큰 최소화 마크다운 포맷 (Antigravity 최적화)

Antigravity가 긴 문서나 전체 브랜치 코드를 매번 읽어 토큰을 낭비하지 않도록, `dot`은 아래 2단계 구조를 엄격히 지킵니다.

### ① `docs/dot-feedback/INDEX.md` (1줄 요약 원장)
- Antigravity는 피드백 확인 시 **가장 먼저 `INDEX.md`만 읽습니다.**
- 각 항목은 표의 1행(15단어 이하 요약)으로만 기록합니다.

### ② `docs/dot-feedback/FB-XXX.md` (개별 피드백 카드 · 45줄 이하)
반드시 아래 고정 템플릿을 따릅니다(불필요한 서론·장문 설명 금지):

```markdown
# FB-XXX: <제목>
- **Status:** OPEN
- **Category:** <Balance | Build/Synergy | UX | Architecture | Content | Bug/Edge>
- **Target Branch:** `dot/fb-XXX-<slug>`
- **Base Commit:** `<main short hash>`

## Problem / Opportunity
- (1~2줄로 현재 문제나 개선 기회 요약)

## Proposal (최대 3개)
- (핵심 제안 1)
- (핵심 제안 2)
- (핵심 제안 3)

## Tradeoff / Risk
- (반대 관점, 부작용, 밸런스 위험 1~2줄)

## Code Map (선택 반영용)
- `파일경로` — `심볼명` (L시작-L끝): 변경 요약
- Commit: `<commit-hash>` (독립 cherry-pick 가능 단위 권장)

## Decision Questions for User (1~2개)
1. (사용자가 바로 A/B로 답할 수 있는 핵심 질문)
```

---

## 3. 상태(Status) 수명 주기

1. `OPEN`: `dot`이 신규 피드백 작성 + `dot/fb-XXX-...` 브랜치 푸시 완료
2. `REVIEWING`: Antigravity가 사용자와 검토 중
3. `APPROVED`: 사용자가 채택 확정 → Antigravity가 `dot` 브랜치에서 필요한 코드만 `main`에 선택 반영
4. `PARTIAL`: 일부만 채택 반영 (미반영 사유 1줄 메모)
5. `REJECTED`: 기각 (기각 사유 1줄 메모 — `dot`은 동일 제안 반복 금지)

---

## 4. 품질 유지 & 스팸 방지 규칙 (Backpressure)

`dot`은 쉬지 않고 개선점을 탐색하되, 무의미한 토큰 낭비를 막기 위해 아래 규칙을 따릅니다:
1. **관점 순환(Lens Rotation):** 한 분야만 파지 않고 `Balance/Math` → `Build/Synergy` → `UX/Readability` → `Architecture/Data` → `Events/Content` → `Bug/Edge` 관점을 번갈아 점검합니다.
2. **미검토 상한(`OPEN <= 5`):** `INDEX.md`에 `Status: OPEN`인 항목이 **5개 이상** 쌓여 있으면 새 `FB-XXX`를 무한 생성하지 않습니다. 대신:
   - 기존 `OPEN` 프로토타입의 완성도·엣지케이스·코드를 다듬거나,
   - 새로운 `main` 커밋이 올라올 때까지 대기하며 기존 제안의 시뮬레이션/테스트를 보강합니다.
3. **기존 기각 존중:** `REJECTED`된 방향은 사용자가 명시적으로 다시 요청하지 않는 한 재제안하지 않습니다.

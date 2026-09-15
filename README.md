# 오 나의 헤르메스 (Oh My Hermes)

**쓸수록 진짜로 자라는 AI 에이전트**에 프린세스메이커식 게이미피케이션을 입힌 프로토타입.
에이전트는 사용자 컴퓨터에 설치된 [Hermes Agent](https://github.com/NousResearch/hermes-agent)이고, 게임은 그 에이전트가 실제로 쌓은 스킬·기억을 성장 단계·능력치·직업으로 보여 준다.

- 구조: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) ← 현재 기준
- 초기 기획서(세계관·아트·사업 모델): [docs/GDD.md](docs/GDD.md)

## 준비물

- Hermes Agent 설치 (`hermes --version`)
- 도구 호출이 되는 모델 — 수업에서 실제로 스킬·기억을 만들려면 필요 (전용 프로필에만 설정)

## 실행

```bash
node bridge/server.mjs
```

```bash
npm --prefix app install
npm --prefix app run dev
```

http://localhost:5173 → 새로 키우기 → 헤르메스 연결(전용 프로필 자동 생성) → 집사 상담 → 수업.

## 전용 프로필

오마이헤르메스는 기본 헤르메스 프로필을 건드리지 않는다.

| 프로필 | 역할 |
|---|---|
| `ohmyhermes` | 자라나는 에이전트 (스킬·기억·세션 분리) |
| `omhbutler` | 커리큘럼을 짜는 집사 (기억 저장 안 함) |

에이전트의 두뇌(모델) 바꾸기 — 이 프로필에만 적용된다:

```bash
hermes -p ohmyhermes model
```

에이전트가 실제로 배운 것 확인:

```bash
hermes -p ohmyhermes journey
```

## 게임 아트

`scripts/gen-assets.mjs codex` — ChatGPT 로그인된 Codex CLI로 생성 (API 키 불필요).
생성 후 `swift scripts/cutout.swift <png…>` → `uv run --with pillow python scripts/clean-alpha.py` → `uv run --with pillow python scripts/optimize-assets.py`.
원본은 `art-src/`, 게임에는 WebP만 들어간다.

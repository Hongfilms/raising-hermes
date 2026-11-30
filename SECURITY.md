# Security & Safety

Oh My Hermes drives a **real AI agent on your own computer**. Read this before you run it.
(한국어 요약은 아래에 있습니다.)

## What the agent can actually do

| Capability | When it opens | Guard rails |
|---|---|---|
| Run tools (files, terminal) during lessons | Always (that is how it learns) | Runs inside a **Docker container**. It sees only folders inside its own profile: the lesson folder and Hermes' own sandbox home (read-write), plus its skills and caches (read-only). No home folder, no login files, no `.env` |
| Read a folder you open for it ("workplace") | Adolescent stage, opened by you | Real-path checks: inside home / external disks only; never `~`, a whole disk, `~/.hermes`, `~/.ssh`, `~/Library`, or a parent of those |
| Write to a workplace | Young-adult stage **and** Trust & Safety exam ≥ 70 | You switch each folder to read-write yourself; mounted per folder |
| Run delegated work without asking | Write license **and** 3+ 👍, ≥ 80% 👍, no recent 👎 | Risky-looking requests (payments, sending, deleting, logins) are never auto-run |
| Web | Research / Trust & Safety lessons only | Search and read only — no browser or computer control is given |
| Spend money | Only if you add an OpenRouter key | Daily budget in the village settings |

Lessons use Hermes one-shot mode (`hermes -z`), which **executes tools without asking for approval**. Docker isolation is what keeps that safe, so keep Docker Desktop running. Without Docker the lesson profile must not be used.

## Controls you have

- **Emergency stop** (🛑 in the header, also on the phone): kills the running Hermes process tree and stops only the residents' containers. Nothing starts again until you press resume — even across bridge restarts.
- **Activity log** (🧾): every run records tools, commands, files written and web lookups, read from Hermes' own `state.db`, not from the agent's self-report.
- The game never touches your **default Hermes profile**. It only uses its own profiles (`ohmyhermes`, `omhNN`, `omhbutler`) and always passes `-p`.

## Network exposure

- The bridge listens on `127.0.0.1` only (default port 8790). It rejects requests whose `Host` is not `localhost`/`127.0.0.1` (blocks DNS rebinding) and whose `Origin` is not the game screen (blocks other websites).
- Any **local program** on your machine can still call the bridge. Do not run it on a shared computer.
- **Phone access** is off by default. When on, it listens on your LAN / Tailscale address (default 8788), serves the built app, requires a 6-digit PIN, stores only hashed session tokens, locks after repeated wrong PINs, and refuses settings, folder opening and workplace changes.
- Never expose the phone port to the public internet (no port forwarding).

## Secrets

- The game never asks for or stores API keys in its own files except the optional OpenRouter key (`~/.hermes/ohmyhermes-village/openrouter.key`, mode 600). Model logins (e.g. ChatGPT) are done by you through Hermes.
- Backups exclude login files. Strings that look like keys are masked in the activity log.

## Not for children

This is an experiment for adults running agents on their own machine. It is **not designed or reviewed for use by children**.

## Known limits

- Hosted brains with built-in web search (e.g. ChatGPT login) search on the provider side, so those lookups don't appear in the activity log.
- The agent is told not to delete existing files in a writable workplace, but that is an instruction, not a hard guarantee. Back up important folders before granting write.
- macOS only for now (some features use `osascript`, Finder and Swift).

## Reporting a vulnerability

Please open a GitHub security advisory (Security → Report a vulnerability) rather than a public issue.

---

## 한국어 요약

- 이 게임은 **내 컴퓨터에서 진짜 에이전트를 돌립니다.** 수업은 승인 없이 도구를 실행하는 방식이라 **Docker 격리**가 안전의 바탕입니다. Docker Desktop을 켜 두세요.
- 권한은 단계로 열립니다: 사춘기 = 열어 준 폴더 읽기 → 청년 + 신뢰·안전 시험 70점 = 쓰기 → 👍 기록이 쌓이면 묻지 않고 일하기. 결제·보내기·삭제·로그인처럼 보이는 일은 자동으로 하지 않습니다.
- 🛑 비상 정지와 🧾 활동 기록(Hermes 기록에서 직접 읽음)이 있습니다.
- 브릿지는 이 컴퓨터(127.0.0.1)에서만 열리고 다른 웹사이트의 요청은 막습니다. 다만 이 컴퓨터의 다른 프로그램은 부를 수 있으니 함께 쓰는 컴퓨터에서는 돌리지 마세요.
- 폰 창구는 기본 꺼짐, PIN 필요, 인터넷에 공개하지 마세요.
- 기본 Hermes 프로필은 건드리지 않습니다.
- **아이용이 아닙니다.** 어른이 자기 컴퓨터에서 쓰는 실험작입니다.

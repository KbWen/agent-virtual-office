# Work Log: chore/upgrade-agentic-os-v1.9.1

## Header

- Branch: `chore/upgrade-agentic-os-v1.9.1` (cut from origin/main @ 2eca997)
- Classification: `hotfix`
- Classified by: `claude-opus-5-6`
- Frozen: `true`
- Created Date: `2026-12-23`
- Owner: `KbWen`
- Guardrails Mode: `Full`
- Current Phase: `ship`
- Diff Base SHA: `2eca997`
- Checkpoint SHA: `2eca997`
- Recommended Skills: `verification-before-completion (auto), red-team-adversarial (review)`
- Primary Domain Snapshot: `none`
- SSoT Sequence: `174`

---

## Session Info

- Agent: `claude-opus-5-6`
- Session: `2026-12-23T11:31:42Z`
- Platform: `claude-code`
- Override: none
- Guardrails loaded: §1, §2, §4, §7, §8.1, §10 (core) + §5, §12 (read whole)
- Context Read Receipt: current_state.md (Update Sequence 174) · archived v1.8.39 upgrade log · repo-gotchas · upstream CHANGELOG 1.8.40 to 1.9.1

---

## Task Description

Owner (2026-12-23, verbatim): "更新一下最新版的大腦，並同步到本地和線上main".
Upgrade the governance brain Agentic OS v1.8.39 (21b2a9a) to v1.9.1 (0cf78ed, upstream main tip = tag), merge it into the
online main, then bring the local main checkout to the same commit without losing its uncommitted files.
hotfix class: the deploy replaces deploy.sh and regenerates .agentcortex-manifest (engineering_guardrails §10.4).

---

## Phase Sequence

| Phase | Status | Entered | Notes |
|---|---|---|---|
| bootstrap | done | 2026-12-23T11:31:42Z | hotfix, Full |
| plan | done | 2026-12-23T11:31:42Z | plan below |
| implement | done | 2026-12-23T11:31:59Z | deploy v1.9.1 (manifest deployed_at) |
| review | done | 2026-12-23T11:37:47Z | independent subagent, PASS |
| test | done | 2026-12-23T11:37:47Z | validate x2, vitest, build |
| ship | done | 2026-12-23T11:37:47Z | SSoT 174 -> 175 |

---

## Phase Summary

- bootstrap: hotfix (provenance escalation); product code out of scope.
- plan: Target: the manifest-tracked framework files that differ between 21b2a9a and 0cf78ed; nothing newly deployable; 3 golden rows removed upstream (retired skill verification-before-completion). Source: scratchpad clone of the manifest source_repo at 0cf78ed. Steps: deploy with absolute target; keep the 4 team-edited files (current_state.md, .claude/settings.json, .codex/INSTALL.md, .gitattributes product block); delete the retired skill's two paths as the upstream upgrade note says; byte parity against source; validate, tests, build; independent review; closure in the same PR. Risk: new always-loaded AGENTS.md rules change agent behaviour (shipped-spec ACs now hold). Rollback: git revert of the squash commit; every change is tracked. Confidence: 90%.
- implement: deploy.sh from upstream 0cf78ed with absolute target: 86 updated / 2 skipped / 0 new / 3 removed from template / 118 unchanged / 1 kept with edits. .codex/INSTALL.md force-overwrite reverted to HEAD; retired skill verification-before-completion deleted in both places; installers/deploy_brain.sh exec bit as upstream; sidecars read and removed. Git: 87 modified, 3 deleted, 1 mode change, framework paths only.
- review: PASS. Independent subagent: no blocking finding; 203 of 207 manifest files equal upstream, the other 4 are project-owned; no dangling live reference; no new network or remote-code path in the changed scripts.
- test: PASS. validate.sh and validate.ps1 fail=0; vitest 207 files, 3436 passed, 1 skipped; build ok.
- ship: PASS. SSoT 174 -> 175, one Ship History entry rotated, log archived.
- ⚡ ACX

---

## Gate Evidence

- Gate: bootstrap | Verdict: PASS | Classification: hotfix | Timestamp: 2026-12-23T11:31:42Z
- Gate: plan | Verdict: PASS | Classification: hotfix | Timestamp: 2026-12-23T11:31:42Z
- Gate: implement | Verdict: PASS | Classification: hotfix | Timestamp: 2026-12-23T11:31:59Z
- Gate: review | Verdict: PASS | Classification: hotfix | Timestamp: 2026-12-23T11:37:47Z
- Gate: test | Verdict: PASS | Classification: hotfix | Timestamp: 2026-12-23T11:37:47Z
- Gate: ship | Verdict: PASS | Classification: hotfix | Timestamp: 2026-12-23T11:37:47Z

---

## External References

| Type | Path / URL | Notes |
|---|---|---|
| Upstream | https://github.com/KbWen/agentic-os.git @ 0cf78ed7f29f4ced855c3671ecad3b3868b1e67c | v1.9.1 |

---

## Known Risk

- Rollback: revert the squash commit; every changed file is tracked.
- Behaviour change for agents: v1.9.x treats draft, frozen and shipped specs as binding, and leaves finished work uncommitted until the owner asks.
- Pre-existing spec status drift matters more now: living-office-events.md and responsive-office-roster.md say draft although shipped; ux-vibe-rebalance.md and worktree-identity-and-token-continuity.md say frozen while the index says Shipped. Not changed here (frozen specs need the owner).
- current_state.md is 46 KB; the new advisory limit is 20 KB.
- The next deploy will again force-update .codex/INSTALL.md (core).

---

## Conflict Resolution

none

---

## Decisions

### D-1: Delete the retired skill
- Decision: remove verification-before-completion from .agent/skills and .agents/skills.
- Reason: retired upstream in v1.9.0; its gates live in shared-contracts.md; Codex and Gemini would still load the old copy. The files had no project edits. → local

### D-2: Keep the project .codex/INSTALL.md
- Decision: revert the deploy's overwrite, as in the v1.8.39 upgrade.
- Reason: upstream did not change the file; the overwrite only removed the AVO native Codex hooks section. → local

---

## Security Findings

- Supply chain: source pinned to 0cf78ed7f29f4ced855c3671ecad3b3868b1e67c (tag v1.9.1 = upstream main tip), cloned from the manifest source_repo; deploy.sh diff read before running.
- No credentials in the diff; no CI workflow or product code touched. Findings: none.

---

## Drift Log

- Skip Attempt: NO
- Token Leak: NO

---

## Evidence

- Pre-deploy: validate pass=99 warn=4 fail=0 skip=6 on 2eca997; 206 of 210 manifest files match their recorded hash, the other 4 are the known team-edited files.
- Post-deploy: validate.sh and validate.ps1 both pass=116 warn=6 fail=0 skip=5 (2 of the 6 WARN were this open log, fixed at ship).
- vitest: Test Files 207 passed (207); Tests 3436 passed, 1 skipped (3437). vite build: exit 0.
- Demonstration: `bash <clone>/.agentcortex/bin/deploy.sh "$(pwd)"` -> "Summary: 86 updated (1 locally-modified core force-updated) / 2 skipped / 0 new / 3 removed / 118 unchanged / 1 kept with your edits".

---

## Resume

- State: SHIPPED (hotfix). Merge into main and the local main sync are recorded by git, not here.

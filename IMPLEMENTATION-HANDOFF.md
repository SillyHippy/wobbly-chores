# Wobbly Chores — Implementation Handoff

**Repository:** https://github.com/SillyHippy/wobbly-chores  
**Canonical branch:** master  
**Baseline as last verified:** 030b278f9124282b41505388756580126aa01ae9

## Owner decisions — follow these

1. **Start from the latest merged master.** Rebuild Home v2 fresh. Do not port the unpublished draft from another Replit conversation; it is not in GitHub and the owner chose to start fresh.
2. **Use synthetic data only.** Start with a fresh test/staging database and fixtures. Do not copy, inspect, import, or migrate family production data.
3. **Stage first.** Deploy the merged baseline to an isolated staging environment before implementing the modernization. Keep production and family data untouched during implementation and validation.
4. **Complete the whole plan before the first public launch.** No partial or knowingly unfinished public release. Implement every phase/task card and satisfy its acceptance criteria, including optional P11 AI and P12 Town because the owner requested the complete scope.
5. **Treat MODERNIZATION-PLAN.md as the full technical source of truth.** It contains the full v4 plan, task cards, architecture, security/safety constraints, and phase gates. Do the work in order and verify each gate; do not infer completion from flags or legacy features.
6. **Preserve safeguards.** Keep new features behind flags until validated; do not change rewards/payouts or spend on paid assets/services without explicit owner approval. Keep child-safety and access controls intact.
7. **Do not claim deployment/readiness without evidence.** The DartNode and Zo documents are notes, not active access. Request host secrets only through secure Secrets tooling. The owner intends to deploy from GitHub after the full app is finished.

## Verified GitHub state

- PR #1: https://github.com/SillyHippy/wobbly-chores/pull/1 — closet/Spin fixes, feature flags, initial UI foundation, and local backup/restore tooling.
- PR #2: https://github.com/SillyHippy/wobbly-chores/pull/2 — five-tab navigation and pinned GitHub Actions checks. Hosted run 46772793341 passed before merge.
- No production database or deployment has been accessed or changed.
- The Home v2 draft was only local to a different conversation; it is deliberately excluded. Reimplement it from master and validate it in this repo.

## Definition of complete

Every task card and phase gate in MODERNIZATION-PLAN.md passes. That includes full regression and visual checks; true 3D engine/pets/outfits/house/social/avatar work; chore steps; push; economy and optional AI/Town scope; isolated staging and off-server restore; real target-device performance and push checks; family trial feedback; rollback/release preparation. No public release until these are complete and the evidence is recorded.

# Production gates

Honest status against `MODERNIZATION-PLAN.md` phases P0–P13. Nothing here accepts a gate. PR #4 stays unmerged. `penalty.free_sendbacks` is still 2. There is still no per-kid chore allow-list.

Words used below:

- **done** — the plan's acceptance for that phase has been met, including the things only Joseph can do.
- **code-ready** — the code for that slice exists and has been checked on this branch or on master, and a person can try it. The phase gate is still open.
- **needs Joseph** — a person, a phone, a host, a secret, or a decision is still required. Code in the repo does not finish it.

| Phase | Status | What is true | Still required |
| --- | --- | --- | --- |
| P0 Safety net | needs Joseph | Backup, restore-drill, and staging scripts exist and have a synthetic dry run. Flags default off and an owner change writes an audit row. | A real restic repository, the backup password, an isolated host, and a restore that Joseph watches. The baseline file is not a release baseline. |
| P1 UI shell | code-ready | Home, Jobs, Shop, Closet, and the visual checks landed on master (PR #3). This branch's hosted run on `da8f56e` passed the 0.5% picture check and hardening. | Joseph's phone review and a one-day staging trial. Those are the phase gate. |
| P2 3D engine | code-ready | The engine is behind flags that stay off. Chunks are split. Home does not fetch them while the flags are off. | Phone frame rate. Software WebGL does not count. |
| P3 3D pets | needs Joseph | Eight original GLB prototypes, a behavior actor, and a dev gallery exist. Home still uses the flat pet. | Joseph looking at the models, and a decision to turn the flag on after P0 and P1. Art is not finished. |
| P4 Outfits | needs Joseph | Closet still equips through the server and shows a flat preview. Socket outfits are a gallery prototype. | A reviewed fit on the real closet, not the gallery. |
| P5 Several pets | needs Joseph | Pets do not play together. The social flag is off and the feature is not built. | The whole phase. |
| P6 Ragdoll | needs Joseph | The ragdoll flag is off. The avatar is not a ragdoll. | The whole phase. |
| P7 House | needs Joseph | The house screen is the earlier room, not a builder you extend. | The whole phase. |
| P8 Chores | code-ready | Steps, a checklist, Focus, Hear it, send-back, 25 templates, Renew, a 14-day claim list, and Focus resume on this phone. | Joseph’s decision on the free-pass default (still 2) and on a per-kid allow-list (not built). He still has to watch a kid use Focus. |
| P9 Push | needs Joseph | Reminders save on this phone. Web push and quiet-hour delivery are not built. | The push work, and a device that can receive it. |
| P10 Codes and economy | code-ready | Typed codes and a printable batch. Case and spaces fold together. One-time forever. A picture on the slip. A one-letter miss shows the hint, not the hiding spot. No QR. | Joseph still has to try the paper slips. Non-point prizes are not built. |
| P11 AI chat | needs Joseph | Chat can be configured. It is optional and not required for the family loop. | A provider key if he wants it, and a check that kids are not sent off-site. |
| P12 Town | needs Joseph | The town screen is the flat street. A 3D town was optional and is not built. | Only if he still wants it. |
| P13 Release | needs Joseph | No deploy, no family trial, no Android package. | Everything in P0 and P1, then his explicit yes. |

# Red team and blue team

Date: 2026-12-03. Synthetic data only. No production server was touched.

## Red team

- A brand-new household still lists the seeded sample people (Tristan, Kimberly) as waiting to join. That is confusing and, on a real install, would look like strangers in the family. The seed is for development. A production boot should not present those names as members.
- Secret codes are stored in plaintext so a parent can reprint a slip. Anyone who can read the database can read every unused code. That is acceptable for a family SQLite file on a machine Joseph controls. It is not acceptable to copy that file into git, chat, or a public host.
- A guess that is one letter off exactly one live code returns that code’s hint. A random guess does not. The hiding spot is not returned. A kid who can try many one-letter edits can still learn which hints exist. The attempt log and the rate limit are the backstop. The hint is a nudge, not the code.
- Pet, Play, and Rest now write a care row. They do not spend coins. Feed still spends coins only when the kid can afford it. A broke kid can still eat.
- Send-back points still go through the ledger. The free-pass default is still 2. The second return does not deduct until Joseph changes the setting.
- There is no per-kid allow-list. Any kid can claim a shared chore. That is the current rule, not a hole that was opened in this run.
- Kid accounts cannot open the parent dashboard. Step-up is still required to publish chores, renew them, and print codes.
- The 3D engine stays unloaded while its flag is off. Prototype pets are not something a child should be told are finished.

## Blue team

- Custom codes fold case and spaces. `cush ion7` and `CUSHION7` are one code. A duplicate word is rejected. A batch is single-use: the second redeem is refused.
- Focus step index is written to this phone’s storage when the step changes, and read back when the chore opens again.
- Renew bumps the chore version and does not rewrite old claims.
- Template text for the living room matches the plan’s example.
- No QR code was added.
- No paid asset and no copied game model was added.
- Backup docs now say encryption is not required and the first host is Zo Computer, with DartNode as a possible later move. Nothing was deployed.

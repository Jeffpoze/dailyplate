# TiKwit

Mobile-first everyday meal suggestions and kitchen companion (formerly DailyPlate). Run by hosting dist/ on a static web server. The original storage key and deployed origin are preserved for existing browser data.

22 original recipe ideas, generated dish photography, daily rotation, short recipes, pantry-aware ranking, grocery suggestions by store, optional interface audio, cooking timers, accessible reduced-motion styling. Nutrition and CAD costs are illustrative estimates, not diet targets or current retail quotes.

## NutriJournal exchange

Based on Jeffpoze/nutrition-journal's native backup format 3 (src/backup.js, src/pantry.js, src/shopping.js). In NutriJournal choose Settings → Data & Backup → Save backup, then import in TiKwit’s Journal tab. TiKwit extracts individual food records, pantry balances (stock movements less non-deleted diary usage), and unchecked manual shopping records. It does not copy doses, health samples, body scans or notes. Imported inventory is a snapshot; local changes are estimates in TiKwit only, never remote writes. Exact ingredient name and unit matches only; no guessed grams/cup conversions.

Export planned meals and grocery items back to a native-format backup. Explicitly confirmed consumed meals can be exported separately, with nutrition values null rather than estimated. Stable IDs prevent repeat restore duplicating the same item. Restore in NutriJournal and review. No delete markers, credentials or private records in source.

Live encrypted sync is NOT connected: NutriJournal's device vault sync derives keys from a pairing secret, encrypts with XChaCha20-Poly1305 and uses authenticated relay endpoints. The existing relay lacks browser CORS. A separate scoped, audited companion client or approved native share route is needed for continuous bidirectional stock changes. Do not weaken the sync protocol, expose the existing vault key in source or send it to a general proxy. No production changes were made to NutriJournal.

## QA

Run from the project root:
- node tests/bridge.test.cjs
- node tests/render.test.cjs
- node --check dist/app.js

Fixture tests verify data format, inventory math, non-duplication within exports, prepared vs consumed distinction, unknown nutrition, all route render branches, quick preference, and local snapshot adjustment. The native NutriJournal backup reader and restore planner also accepted a synthetic exported file with duplicate protection; unrelated scan/lookup dependencies were stubbed. Physical phone, real backup restore, and visual browser re-test remain pending.

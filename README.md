# DailyPlate

Mobile-first browser-local meal planning prototype. Open dist/index.html or host dist on a static web server.

13 original recipe concepts with generated food photography, date-based meal rotation, swaps, cooking mode, timers, optional synthesis-based interface chimes, pantry tracking and shopping quantities. Nutrition and price values are demonstration estimates; no nutrition goals are prescribed.

Local storage key: dailyplate.v1. Data exports use dailyplate.exchange.v1; imports require confirmation and replace browser-local data. No live external integrations or telemetry.

## NutriJournal integration
Pending NutriJournal repository/API access. Design proposal: shared authenticated API with stable ingredient IDs and canonical units; a server-authoritative inventory ledger; idempotent meal-prepared events; separate explicit meal-consumed events; versioned changes and conflict reconciliation; account-scoped authorization, encrypted transport and opt-in data sharing. No personal health data belongs in source control. The existing JSON export is a DailyPlate backup format, not a verified NutriJournal format.

## QA evidence
Browser desktop preview: meal swap and changed nutrition summary; recipe detail; cooking step advancement and running timer; adding pantry stock; a checked grocery transferred to pantry; grocery list recalculated. JS syntax validation. Mobile device testing and full integration verification pending.

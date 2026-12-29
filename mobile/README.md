# TiKwit Mobile 0.3.0 — companion preview

Native Expo/React Native app for iOS and Android. It uses NutriJournal's existing encrypted relay and data model; no new paid service is required. The web prototype remains separate.

## Pair once

1. Open the existing NutriJournal app → Settings → Connections → Pairing code.
2. In TiKwit → Settings, enter the same vault pairing code **on your own phone**. Never send it in chat, GitHub or email: it grants access to the entire vault. TiKwit restricts its local cache to pantry, inventory movements, food/drink records, shopping and planned meals.
3. Once paired and records are retrieved, both apps use the same records. TiKwit pulls on launch, resume, every minute while open, and before/after shared changes. An interrupted upload is retained for retry. It does not promise background synchronization when closed; OS and NutriJournal's existing schedule determine availability.
4. Confirm preparation separately from consumption, and review ingredient amounts. A fresh pull, stable IDs, append-only inventory movements and tombstones reduce duplicate deductions; simultaneous changes on different phones can still conflict, so review negative balances. Nutrition is labeled as sample unless confirmed; missing journal nutrients remain unknown.

## Install preview

Android: open the repository Actions tab and select the successful **TiKwit Android preview** run for this branch. Download the artifact, extract the APK, and install on your own device. The APK is preview-signed, not Play Store production signing. If CI is unavailable, install Android SDK/JDK 17, run npm ci, npx expo prebuild --platform android --no-install, then cd android && ./gradlew :app:assembleRelease.

iPhone: with Xcode on your Mac and a device connected, run npm ci and npx expo run:ios --device from mobile/. Choose your Apple development team in Xcode. No paid account or TestFlight deployment has been requested; free personal signing is temporary and subject to Apple limits.

## Evidence and remaining work

- Three automated sync/storage tests pass against a synthetic relay running the exact NutriJournal encryption/envelope protocol; no real vault accessed.
- Android and iOS JavaScript/Hermes export passed with food assets; Android native prebuild passed.
- Actual signed APK build, iPhone signing, physical device UI/accessibility checks, and paired live-vault QA remain pending until verified. No claims of production readiness.
- Existing NutriJournal main branch, server, signing, database and live records are untouched.

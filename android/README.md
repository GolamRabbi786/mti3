# Maliha Travels International (MTI) — Native Kotlin Android APK

This folder contains the complete **Kotlin (`.kt`)** Android project for **Maliha Travels International (MTI)**, package `com.malihatravels.app` (v2.0.0, minSdk 24 / Android 7.0+, targetSdk 35 / Android 15).

## Included Features (Synced Live with Web Platform)
- Flights (One Way, Round Way, Multi-City, cabin filtering, Cheapest/Fastest sort, Explore Fares, Duffel Airways excluded)
- Hotels, Tours & Packages, Visa Directory, Gift Cards, Club Limitless Rewards
- Manual Payment Gateways & Bank Accounts (added from Admin Panel)
- Advance Wallet Deposits, TrxID & Payment Slip Upload (native Android Camera/Gallery/PDF picker)
- Base-Only Agent B2B Pricing for Flights & Hotels
- Native PDF / CSV Downloads (`DownloadManager` + `MediaStore` + `window.print()` via Android `PrintManager`)
- Full Admin Panel, Operations Manager Portal, Ticketing Staff Desk & Live Chat
- Custom Branded MTI Splash Screen, Offline Retry Screen, Server URL Switcher, and Hardware Back Navigation

## Kotlin Source Files (`/android/app/src/main/java/com/malihatravels/app/`)
- `MainActivity.kt` — Entry activity, WebView host, back-navigation, quick menu & server URL dialog
- `MtiConfig.kt` — Brand colors, version metadata, live Shared/Dev server URLs & persistence
- `MtiWebClients.kt` — `WebViewClient` + `WebChromeClient` (file uploads, external links, blob/data download & print hooks)
- `MtiBridge.kt` — `@JavascriptInterface` (`window.MtiAndroidApp`) native bridge
- `MtiDownloadHelper.kt` — `DownloadManager`, `MediaStore` base64/data URI saver & `PrintManager` PDF export
- `MtiSplashView.kt` — Branded navy/gold animated splash overlay
- `MtiOfflineView.kt` — Native offline/error fallback with Retry, Server URL switcher, Call & WhatsApp
- `MtiNetworkHelper.kt` — Active connectivity check (API 24–35)

## Signed APK Location
- `/android/app/build/outputs/apk/release/maliha-travels-mti.apk`
- Served directly in **Admin Panel → Android APK** (`/api/app/apk/download`)

## Rebuild
```bash
bash android/build-apk.sh
```
Or open `/android` directly in Android Studio (JDK 17, compileSdk 35).

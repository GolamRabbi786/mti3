# Meridian Ops — Native Android (Kotlin + Jetpack Compose)

This module mirrors the web platform's Firestore schema (`firebase-blueprint.json`), Firebase Authentication, Role-Based Access Control (`customer`, `staff`, `manager`, `admin`), and live Express REST proxy (`/api/flights/search`, `/api/hotels/search`).

## Setup in Android Studio
1. Open the `/android` folder in Android Studio (Ladybug or newer, JDK 17).
2. Download `google-services.json` for your Android app from Firebase Project `gen-lang-client-0548621271` in the Firebase Console and place it at `/android/app/google-services.json`.
3. Update `API_BASE_URL` in `/android/app/build.gradle.kts` if deploying to a custom backend domain.
4. Sync Gradle and run on an emulator or physical Android device (minSdk 26).

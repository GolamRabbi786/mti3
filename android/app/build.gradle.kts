plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.malihatravels.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.malihatravels.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 250
        versionName = "2.5.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

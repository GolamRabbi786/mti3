package com.malihatravels.app

import android.content.Context
import android.net.Uri

/**
 * Central configuration for the Maliha Travels International (MTI) Android APK.
 *
 * Loads the live MTI application directly inside the native Android WebView
 * (including the Google/AI Studio auth handshake bridge so it never kicks the
 * user out to Chrome or displays an empty screen).
 */
object MtiConfig {
    const val APP_NAME = "Maliha Travels (MTI)"
    const val PACKAGE_NAME = "com.malihatravels.app"
    const val VERSION_NAME = "2.5.1"
    const val VERSION_CODE = 251

    const val DEFAULT_SERVER_URL =
        "https://ais-pre-peb3lzmfnlmry6k7akp6ry-1023098703070.asia-southeast1.run.app/"
    const val DEV_SERVER_URL =
        "https://ais-dev-peb3lzmfnlmry6k7akp6ry-1023098703070.asia-southeast1.run.app/"

    const val SUPPORT_PHONE = "+8809678332211"
    const val SUPPORT_WHATSAPP = "+8801711000000"
    const val SUPPORT_EMAIL = "info@malihatravels.com"

    const val BRAND_NAVY = 0xFF00026E.toInt()
    const val BRAND_NAVY_DARK = 0xFF000147.toInt()
    const val BRAND_INDIGO = 0xFF1E3A8A.toInt()
    const val BRAND_GOLD = 0xFFFCCD03.toInt()
    const val BRAND_EMERALD = 0xFF00A88F.toInt()
    const val BRAND_SURFACE = 0xFFF3F6FF.toInt()

    private const val PREFS_NAME = "mti_app_prefs"
    private const val KEY_SERVER_URL = "server_url"
    private const val KEY_DESKTOP_MODE = "desktop_mode_enabled"
    private const val KEY_LAST_VERSION_CODE = "last_version_code"
    private const val KEY_FLOATING_X = "floating_arrow_x"
    private const val KEY_FLOATING_Y = "floating_arrow_y"
    private const val KEY_AUTH_TOKEN = "persisted_auth_token"
    private const val KEY_AUTH_USER_JSON = "persisted_auth_user_json"
    private const val KEY_LOCAL_SESSION_EMAIL = "persisted_local_session_email"

    fun getServerUrl(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val saved = prefs.getString(KEY_SERVER_URL, null)?.trim()
        return normalizeUrl(if (saved.isNullOrEmpty()) DEFAULT_SERVER_URL else saved)
    }

    fun setServerUrl(context: Context, rawUrl: String): String {
        val normalized = normalizeUrl(rawUrl)
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SERVER_URL, normalized)
            .apply()
        return normalized
    }

    fun resetServerUrl(context: Context): String {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_SERVER_URL)
            .apply()
        return DEFAULT_SERVER_URL
    }

    fun isDesktopMode(context: Context): Boolean {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_DESKTOP_MODE, false)
    }

    fun setDesktopMode(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_DESKTOP_MODE, enabled)
            .apply()
    }

    fun getFloatingPosition(context: Context): Pair<Float, Float>? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (!prefs.contains(KEY_FLOATING_X) || !prefs.contains(KEY_FLOATING_Y)) {
            return null
        }
        return Pair(prefs.getFloat(KEY_FLOATING_X, 0f), prefs.getFloat(KEY_FLOATING_Y, 0f))
    }

    fun setFloatingPosition(context: Context, x: Float, y: Float) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putFloat(KEY_FLOATING_X, x)
            .putFloat(KEY_FLOATING_Y, y)
            .apply()
    }

    fun saveAuthSession(context: Context, token: String, userJson: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_AUTH_TOKEN, token)
            .putString(KEY_AUTH_USER_JSON, userJson)
            .commit()
    }

    fun getAuthToken(context: Context): String {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_AUTH_TOKEN, "")
            .orEmpty()
    }

    fun getAuthUserJson(context: Context): String {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_AUTH_USER_JSON, "")
            .orEmpty()
    }

    fun saveLocalSessionEmail(context: Context, email: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_LOCAL_SESSION_EMAIL, email)
            .commit()
    }

    fun getLocalSessionEmail(context: Context): String {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_LOCAL_SESSION_EMAIL, "")
            .orEmpty()
    }

    fun clearAuthSession(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_AUTH_TOKEN)
            .remove(KEY_AUTH_USER_JSON)
            .remove(KEY_LOCAL_SESSION_EMAIL)
            .commit()
    }

    fun hasSavedAuthSession(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val hasTok = !prefs.getString(KEY_AUTH_TOKEN, null).isNullOrBlank()
        val hasLocal = !prefs.getString(KEY_LOCAL_SESSION_EMAIL, null).isNullOrBlank()
        return hasTok || hasLocal
    }

    /**
     * Returns true once after installing or upgrading to a higher APK versionCode
     * so stale WebView HTTP cache is cleared without signing the user out.
     */
    fun consumeVersionUpgrade(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val lastCode = prefs.getInt(KEY_LAST_VERSION_CODE, 0)
        if (lastCode < VERSION_CODE) {
            prefs.edit().putInt(KEY_LAST_VERSION_CODE, VERSION_CODE).commit()
            return true
        }
        return false
    }

    fun normalizeUrl(raw: String): String {
        var url = raw.trim()
        if (url.isEmpty()) return DEFAULT_SERVER_URL
        if (!url.startsWith("http://", ignoreCase = true) && !url.startsWith("https://", ignoreCase = true)) {
            url = "https://$url"
        }
        if (!url.endsWith("/")) {
            url += "/"
        }
        return url
    }

    /**
     * Appends __storage_access_granted=1 when booting an AI Studio *.run.app
     * host without a cached auth cookie so the server skips the JS cookie-check
     * interstitial and jumps directly into the live mobile MTI web app.
     */
    fun buildBootstrapUrl(baseUrl: String, hasAuthCookie: Boolean): String {
        val clean = normalizeUrl(baseUrl)
        val host = extractHost(clean)?.lowercase() ?: return clean
        if (!hasAuthCookie && host.endsWith(".run.app") && !clean.contains("__storage_access_granted=")) {
            val sep = if (clean.contains("?")) "&" else "?"
            return "${clean}${sep}__storage_access_granted=1"
        }
        return clean
    }

    /**
     * Native non-web URI schemes that should be dispatched to Android apps.
     */
    fun isExternalProtocol(url: String): Boolean {
        val lower = url.lowercase()
        return lower.startsWith("tel:") ||
            lower.startsWith("mailto:") ||
            lower.startsWith("sms:") ||
            lower.startsWith("whatsapp:") ||
            lower.startsWith("intent:") ||
            lower.startsWith("geo:") ||
            lower.startsWith("market:")
    }

    /**
     * True while the WebView is traversing the transient cookie/auth handshake
     * before the actual MTI application document finishes loading.
     */
    fun isAuthHandshakeUrl(url: String?): Boolean {
        if (url.isNullOrBlank()) return true
        val lower = url.lowercase()
        return lower.contains("/__cookie_check.html") ||
            lower.contains("applet-auth-bridge") ||
            lower.contains("__aistudio_auth_token=") ||
            lower == "about:blank"
    }

    /**
     * Detects direct APK download URLs so DownloadManager handles them natively.
     */
    fun isDirectApkDownload(url: String): Boolean {
        val lower = url.lowercase()
        return lower.contains("/api/app/apk/download") ||
            lower.endsWith(".apk") ||
            lower.contains(".apk?")
    }

    /**
     * Cleans Android's default WebView "; wv" token from the User-Agent string
     * so mobile Google/AI Studio auth bridges and payment gateways treat the
     * app as a full mobile Chromium browser and never force-open externally.
     */
    fun buildMobileUserAgent(defaultUa: String?): String {
        val base = defaultUa.orEmpty().trim()
        if (base.isEmpty()) {
            return "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
        }
        return base
            .replace("; wv)", ")")
            .replace(";wv)", ")")
            .replace("Version/4.0 ", "")
    }

    /**
     * Builds a Desktop Chrome User-Agent preserving the device WebView's real
     * Chrome version so sites and responsive layouts serve the full desktop view.
     */
    fun buildDesktopUserAgent(defaultUa: String?): String {
        val mobileClean = buildMobileUserAgent(defaultUa)
        val chromeMatch = Regex("Chrome/[0-9.]+").find(mobileClean)?.value ?: "Chrome/131.0.0.0"
        return "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) $chromeMatch Safari/537.36"
    }

    private fun extractHost(url: String): String? {
        return try {
            Uri.parse(url).host
        } catch (_: Exception) {
            null
        }
    }
}

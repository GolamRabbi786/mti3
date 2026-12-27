package com.malihatravels.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast

/**
 * JavaScript <-> Kotlin native bridge exposed as window.MtiAndroidApp inside WebView.
 */
class MtiBridge(
    private val activity: MainActivity,
    private val webView: WebView
) {
    @JavascriptInterface
    fun isAndroidApp(): Boolean = true

    @JavascriptInterface
    fun getAppVersion(): String = MtiConfig.VERSION_NAME

    @JavascriptInterface
    fun getPackageName(): String = MtiConfig.PACKAGE_NAME

    @JavascriptInterface
    fun isDesktopMode(): Boolean = activity.isDesktopModeEnabled()

    @JavascriptInterface
    fun toggleDesktopMode(): Boolean {
        val next = !activity.isDesktopModeEnabled()
        activity.runOnUiThread {
            activity.toggleDesktopMode()
        }
        return next
    }

    @JavascriptInterface
    fun downloadBase64File(base64Data: String, fileName: String, mimeType: String) {
        activity.runOnUiThread {
            MtiDownloadHelper.saveBase64File(activity, base64Data, fileName, mimeType)
        }
    }

    @JavascriptInterface
    fun printCurrentPage(jobTitle: String) {
        activity.runOnUiThread {
            MtiDownloadHelper.printWebView(activity, webView, jobTitle)
        }
    }

    @JavascriptInterface
    fun copyToClipboard(label: String, text: String) {
        activity.runOnUiThread {
            val cm = activity.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
            cm?.setPrimaryClip(ClipData.newPlainText(label, text))
            Toast.makeText(activity, "Copied to clipboard", Toast.LENGTH_SHORT).show()
        }
    }

    @JavascriptInterface
    fun shareText(title: String, text: String) {
        activity.runOnUiThread {
            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, title)
                putExtra(Intent.EXTRA_TEXT, text)
            }
            activity.startActivity(Intent.createChooser(shareIntent, title.ifBlank { "Share via" }))
        }
    }

    @JavascriptInterface
    fun openExternalUrl(url: String) {
        activity.runOnUiThread {
            try {
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                activity.startActivity(intent)
            } catch (_: Exception) {
                Toast.makeText(activity, "Cannot open link", Toast.LENGTH_SHORT).show()
            }
        }
    }

    @JavascriptInterface
    fun showToast(message: String) {
        activity.runOnUiThread {
            Toast.makeText(activity, message, Toast.LENGTH_SHORT).show()
        }
    }

    @JavascriptInterface
    fun openServerSettings() {
        activity.runOnUiThread {
            activity.showServerSettingsDialog()
        }
    }

    @JavascriptInterface
    fun saveAuthSession(token: String, userJson: String) {
        if (token.isNotBlank() && userJson.isNotBlank()) {
            MtiConfig.saveAuthSession(activity, token, userJson)
        }
    }

    @JavascriptInterface
    fun getAuthSession(): String {
        val token = MtiConfig.getAuthToken(activity)
        val userJson = MtiConfig.getAuthUserJson(activity)
        if (token.isBlank() || userJson.isBlank()) return ""
        val escapedToken = org.json.JSONObject.quote(token)
        return "{\"token\":$escapedToken,\"user\":$userJson}"
    }

    @JavascriptInterface
    fun saveLocalSessionEmail(email: String) {
        if (email.isNotBlank()) {
            MtiConfig.saveLocalSessionEmail(activity, email)
        }
    }

    @JavascriptInterface
    fun clearAuthSession() {
        MtiConfig.clearAuthSession(activity)
    }
}

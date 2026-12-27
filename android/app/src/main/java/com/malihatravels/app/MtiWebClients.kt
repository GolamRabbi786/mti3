package com.malihatravels.app

import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.os.Message
import android.webkit.CookieManager
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.ProgressBar
import android.widget.Toast

/**
 * WebViewClient for MTI: keeps ALL http/https pages (including the AI Studio
 * applet-auth-bridge, cookie checks, Google/Firebase sign-in, payment gateways,
 * and every MTI module) strictly inside the APK WebView so Android never pops
 * up an external browser prompt on launch or navigation.
 */
class MtiWebViewClient(
    private val activity: MainActivity,
    private val isDesktopMode: () -> Boolean,
    private val onFirstLoadReady: () -> Unit,
    private val onNetworkError: (String) -> Unit,
    private val onClearError: () -> Unit,
    private val onStatusUpdate: (String) -> Unit
) : WebViewClient() {

    companion object {
        fun injectViewportMode(view: WebView, desktopMode: Boolean) {
            val modeValue = if (desktopMode) "desktop" else "mobile"
            val viewportContent = if (desktopMode) {
                "width=1280, user-scalable=yes"
            } else {
                "width=device-width, initial-scale=1.0"
            }
            val script = """
                (function() {
                  try {
                    var target = '$viewportContent';
                    var applyMeta = function() {
                      var head = document.head || document.documentElement;
                      if (!head) return;
                      var meta = document.querySelector('meta[name="viewport"]');
                      if (!meta) {
                        meta = document.createElement('meta');
                        meta.setAttribute('name', 'viewport');
                        head.appendChild(meta);
                      }
                      if (meta.getAttribute('content') !== target) {
                        meta.setAttribute('content', target);
                      }
                    };
                    applyMeta();
                    if (document.documentElement) {
                      document.documentElement.setAttribute('data-mti-view-mode', '$modeValue');
                    }
                    if (window.__mtiViewportObserver) {
                      window.__mtiViewportObserver.disconnect();
                      window.__mtiViewportObserver = null;
                    }
                    if (${if (desktopMode) "true" else "false"} && window.MutationObserver && document.head) {
                      var observer = new MutationObserver(function() { applyMeta(); });
                      observer.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['content'] });
                      window.__mtiViewportObserver = observer;
                    }
                    window.dispatchEvent(new Event('resize'));
                  } catch (e) {}
                })();
            """.trimIndent()
            view.evaluateJavascript(script, null)
        }

        fun injectPersistedSession(view: WebView, activity: MainActivity) {
            val token = MtiConfig.getAuthToken(activity)
            val userJson = MtiConfig.getAuthUserJson(activity)
            val localEmail = MtiConfig.getLocalSessionEmail(activity)
            val safeTok = org.json.JSONObject.quote(token)
            val safeUser = org.json.JSONObject.quote(userJson)
            val safeEmail = org.json.JSONObject.quote(localEmail)
            val script = """
                (function() {
                  try {
                    var t = $safeTok;
                    var u = $safeUser;
                    var e = $safeEmail;
                    var curT = localStorage.getItem('mti_server_auth_token_v1') || '';
                    var curU = localStorage.getItem('mti_server_auth_user_v1') || '';
                    var curE = localStorage.getItem('mti_local_session_v1') || '';
                    if (!curT && t) localStorage.setItem('mti_server_auth_token_v1', t);
                    if (!curU && u) localStorage.setItem('mti_server_auth_user_v1', u);
                    if (!curE && e) localStorage.setItem('mti_local_session_v1', e);
                    if (window.MtiAndroidApp) {
                      if (curT && curU) {
                        window.MtiAndroidApp.saveAuthSession(curT, curU);
                      }
                      if (curE) {
                        window.MtiAndroidApp.saveLocalSessionEmail(curE);
                      }
                    }
                  } catch (err) {}
                })();
            """.trimIndent()
            view.evaluateJavascript(script, null)
        }

        fun syncSessionToNative(view: WebView) {
            val script = """
                (function() {
                  try {
                    if (!window.MtiAndroidApp) return;
                    var t = localStorage.getItem('mti_server_auth_token_v1') || '';
                    var u = localStorage.getItem('mti_server_auth_user_v1') || '';
                    var e = localStorage.getItem('mti_local_session_v1') || '';
                    if (t && u) window.MtiAndroidApp.saveAuthSession(t, u);
                    if (e) window.MtiAndroidApp.saveLocalSessionEmail(e);
                  } catch (err) {}
                })();
            """.trimIndent()
            view.evaluateJavascript(script, null)
        }
    }

    private var firstLoadComplete = false

    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        return handleNavigation(view, request.url.toString())
    }

    @Deprecated("Deprecated in Java")
    override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
        return handleNavigation(view, url)
    }

    private fun handleNavigation(view: WebView, url: String): Boolean {
        val lower = url.lowercase()

        // 1. Native device protocols (dialer, email, sms, WhatsApp, intent://)
        if (MtiConfig.isExternalProtocol(url)) {
            return openExternal(url)
        }

        // 2. Data URI documents (jsPDF, receipt exports)
        if (lower.startsWith("data:")) {
            MtiDownloadHelper.saveDataUri(activity, url, null, null)
            return true
        }

        // 3. Direct APK file download links -> DownloadManager
        if (MtiConfig.isDirectApkDownload(url)) {
            MtiDownloadHelper.downloadViaManager(
                activity,
                url,
                view.settings.userAgentString ?: "",
                null,
                "application/vnd.android.package-archive"
            )
            return true
        }

        // 4. Everything else (http, https, blob, about) stays INSIDE the APK WebView!
        // This explicitly keeps aistudio.google.com/applet-auth-bridge, __cookie_check.html,
        // Firebase Auth, payment gateways, and every MTI route right inside the app.
        return false
    }

    override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
        super.onPageStarted(view, url, favicon)
        if (MtiConfig.isAuthHandshakeUrl(url)) {
            onStatusUpdate("Securing mobile session…")
        } else {
            onClearError()
            injectPersistedSession(view, activity)
            injectViewportMode(view, isDesktopMode())
            onStatusUpdate("Opening Maliha Travels International…")
        }
    }

    override fun onPageCommitVisible(view: WebView, url: String?) {
        super.onPageCommitVisible(view, url)
        if (!MtiConfig.isAuthHandshakeUrl(url)) {
            injectPersistedSession(view, activity)
            injectViewportMode(view, isDesktopMode())
            if (!firstLoadComplete) {
                firstLoadComplete = true
                onFirstLoadReady()
            }
        }
    }

    override fun onPageFinished(view: WebView, url: String?) {
        super.onPageFinished(view, url)
        CookieManager.getInstance().flush()
        if (!MtiConfig.isAuthHandshakeUrl(url)) {
            injectNativeHooks(view)
            injectPersistedSession(view, activity)
            injectViewportMode(view, isDesktopMode())
            onClearError()
            if (!firstLoadComplete) {
                firstLoadComplete = true
                onFirstLoadReady()
            }
        }
    }

    override fun onReceivedError(
        view: WebView,
        request: WebResourceRequest,
        error: WebResourceError
    ) {
        super.onReceivedError(view, request, error)
        if (!request.isForMainFrame) return

        // Ignore transient aborted redirects during the auth handshake
        val desc = error.description?.toString().orEmpty()
        if (error.errorCode == ERROR_UNKNOWN || desc.contains("ERR_ABORTED", ignoreCase = true)) {
            return
        }

        onNetworkError(
            "Could not load Maliha Travels International (${desc.ifBlank { "Network error" }}). " +
                "Check internet connection and tap Retry."
        )
        if (!firstLoadComplete) {
            firstLoadComplete = true
            onFirstLoadReady()
        }
    }

    override fun onReceivedSslError(
        view: WebView,
        handler: SslErrorHandler,
        error: SslError
    ) {
        // Never silently bypass invalid certificates; cancel safely and show helpful retry UI
        handler.cancel()
        onNetworkError("Secure connection error while loading MTI. Please check device date/time and tap Retry.")
        if (!firstLoadComplete) {
            firstLoadComplete = true
            onFirstLoadReady()
        }
    }

    private fun openExternal(url: String): Boolean {
        return try {
            val intent = if (url.startsWith("intent:", ignoreCase = true)) {
                val parsed = Intent.parseUri(url, Intent.URI_INTENT_SCHEME)
                // If an intent targets a fallback browser URL, load it inside the APK instead!
                val fallback = parsed.getStringExtra("browser_fallback_url")
                if (!fallback.isNullOrBlank() && parsed.resolveActivity(activity.packageManager) == null) {
                    activity.loadUrlInApp(fallback)
                    return true
                }
                parsed
            } else {
                Intent(Intent.ACTION_VIEW, Uri.parse(url))
            }
            activity.startActivity(intent)
            true
        } catch (_: Exception) {
            Toast.makeText(activity, "No app found to handle this link.", Toast.LENGTH_SHORT).show()
            true
        }
    }

    /**
     * Bridges window.print() -> Android PrintManager and intercepts blob:/data:
     * anchor downloads (used by jsPDF E-Tickets, Deposit Receipts, and CSV exports)
     * plus ensures window.open() keeps http/https pages inside the APK WebView.
     */
    private fun injectNativeHooks(view: WebView) {
        val script = """
            (function() {
              if (window.__mtiAndroidHooksInstalled) return;
              window.__mtiAndroidHooksInstalled = true;

              if (window.MtiAndroidApp) {
                var nativePrint = window.print;
                window.print = function() {
                  try {
                    window.MtiAndroidApp.printCurrentPage(document.title || 'MTI Document');
                  } catch (e) {
                    if (nativePrint) nativePrint.call(window);
                  }
                };

                var nativeOpen = window.open;
                window.open = function(url, target, features) {
                  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
                    window.location.href = url;
                    return window;
                  }
                  if (nativeOpen) return nativeOpen.call(window, url, target, features);
                  return null;
                };

                document.addEventListener('click', function(ev) {
                  var a = ev.target && ev.target.closest ? ev.target.closest('a[download]') : null;
                  if (!a) return;
                  var href = a.getAttribute('href') || '';
                  var name = a.getAttribute('download') || 'MTI-Document.pdf';
                  if (href.indexOf('data:') === 0) {
                    ev.preventDefault();
                    var mime = href.substring(5).split(';')[0] || 'application/octet-stream';
                    window.MtiAndroidApp.downloadBase64File(href, name, mime);
                  } else if (href.indexOf('blob:') === 0) {
                    ev.preventDefault();
                    fetch(href)
                      .then(function(r) { return r.blob(); })
                      .then(function(blob) {
                        var reader = new FileReader();
                        reader.onloadend = function() {
                          window.MtiAndroidApp.downloadBase64File(
                            reader.result,
                            name,
                            blob.type || 'application/octet-stream'
                          );
                        };
                        reader.readAsDataURL(blob);
                      })
                      .catch(function() {
                        window.MtiAndroidApp.showToast('Download failed');
                      });
                  }
                }, true);

                // Keep target="_blank" web links inside the APK WebView
                document.addEventListener('click', function(ev) {
                  var link = ev.target && ev.target.closest ? ev.target.closest('a[target="_blank"]') : null;
                  if (!link || link.hasAttribute('download')) return;
                  var href = link.getAttribute('href') || '';
                  if (/^https?:\/\//i.test(href)) {
                    ev.preventDefault();
                    window.location.href = href;
                  }
                }, true);
              }
            })();
        """.trimIndent()
        view.evaluateJavascript(script, null)
    }
}

/**
 * WebChromeClient for MTI: drives the top loading bar, supports file uploads
 * (payment slip screenshots, PDF receipts, Trade License, KYC passport scans),
 * and routes any window.open() call straight into the main WebView.
 */
class MtiWebChromeClient(
    private val activity: MainActivity,
    private val progressBar: ProgressBar,
    private val onRequestFileChooser: (ValueCallback<Array<Uri>>, FileChooserParams) -> Boolean
) : WebChromeClient() {

    override fun onProgressChanged(view: WebView, newProgress: Int) {
        super.onProgressChanged(view, newProgress)
        if (newProgress in 1..99) {
            progressBar.visibility = ProgressBar.VISIBLE
            progressBar.progress = newProgress
        } else {
            progressBar.visibility = ProgressBar.GONE
        }
    }

    override fun onShowFileChooser(
        webView: WebView,
        filePathCallback: ValueCallback<Array<Uri>>,
        fileChooserParams: FileChooserParams
    ): Boolean {
        return onRequestFileChooser(filePathCallback, fileChooserParams)
    }

    override fun onCreateWindow(
        view: WebView,
        isDialog: Boolean,
        isUserGesture: Boolean,
        resultMsg: Message?
    ): Boolean {
        // Route popup URLs straight back into this same WebView instead of opening Chrome
        val hit = view.hitTestResult
        val url = hit?.extra
        if (!url.isNullOrBlank()) {
            val lower = url.lowercase()
            if (lower.startsWith("http://") || lower.startsWith("https://")) {
                view.loadUrl(url)
                return false
            }
            if (MtiConfig.isExternalProtocol(url)) {
                try {
                    activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                } catch (_: Exception) {
                }
                return false
            }
        }
        val transport = resultMsg?.obj as? WebView.WebViewTransport
        if (transport != null) {
            transport.webView = view
            resultMsg.sendToTarget()
            return true
        }
        return false
    }
}

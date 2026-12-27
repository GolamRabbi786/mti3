package com.malihatravels.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast

/**
 * Main entry Activity for the Maliha Travels International (MTI) Android APK.
 *
 * Hosts the complete live MTI mobile web application (Customer, Approved Travel
 * Agent, Ticketing Staff, Operations Manager & Full-Control Admin Panel) directly
 * inside the APK with native Kotlin bridges for file uploads, PDF/CSV downloads,
 * printing, offline recovery, and dynamic server configuration.
 */
class MainActivity : Activity() {

    private lateinit var rootLayout: FrameLayout
    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private lateinit var splashView: MtiSplashView
    private lateinit var offlineView: MtiOfflineView

    private val mainHandler = Handler(Looper.getMainLooper())
    private val splashTimeoutRunnable = Runnable {
        if (::splashView.isInitialized) {
            splashView.dismissSmoothly()
        }
    }

    private lateinit var floatingBar: LinearLayout
    private lateinit var floatingControlsGroup: LinearLayout
    private lateinit var arrowToggleBtn: TextView
    private lateinit var desktopModeBtn: LinearLayout
    private lateinit var desktopModeDot: View
    private lateinit var desktopModeLabel: TextView

    private var floatingExpanded: Boolean = false
    private var hasCustomFloatingPos: Boolean = false
    private val autoHideFloatingRunnable = Runnable {
        collapseFloatingControls()
    }

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var lastBackPressMs: Long = 0L
    private var defaultUserAgent: String = ""
    private var desktopModeEnabled: Boolean = false

    companion object {
        private const val REQ_FILE_CHOOSER = 1001
        private const val REQ_STORAGE_PERMISSION = 1002
        private const val SPLASH_SAFETY_TIMEOUT_MS = 10_000L
        private const val FLOATING_AUTO_HIDE_MS = 3_000L
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        desktopModeEnabled = MtiConfig.isDesktopMode(this)

        // Branded edge-matching status bar & navigation bar
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
        @Suppress("DEPRECATION")
        window.statusBarColor = MtiConfig.BRAND_NAVY
        @Suppress("DEPRECATION")
        window.navigationBarColor = MtiConfig.BRAND_NAVY_DARK

        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P) {
            if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE), REQ_STORAGE_PERMISSION)
            }
        }

        rootLayout = FrameLayout(this).apply {
            setBackgroundColor(MtiConfig.BRAND_SURFACE)
        }

        // Main vertical container: sleek 3dp gold/emerald/indigo loading bar + full WebView
        val contentContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            visibility = View.GONE
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(3))
            progressDrawable = GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                intArrayOf(MtiConfig.BRAND_GOLD, MtiConfig.BRAND_EMERALD, MtiConfig.BRAND_INDIGO)
            )
        }

        webView = WebView(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
            setBackgroundColor(Color.WHITE)
            isVerticalScrollBarEnabled = true
            overScrollMode = View.OVER_SCROLL_IF_CONTENT_SCROLLS
        }

        configureWebView(webView)

        contentContainer.addView(progressBar)
        contentContainer.addView(webView)
        rootLayout.addView(contentContainer)

        // Draggable auto-hiding Arrow pill: tapping the Arrow reveals Desktop Mode + Refresh for 3 seconds
        floatingBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(4), dp(4), dp(4), dp(4))
            alpha = 0.94f
            background = GradientDrawable().apply {
                setColor(0xF0FFFFFF.toInt())
                cornerRadius = dp(26).toFloat()
                setStroke(dp(1), 0x5500026E)
            }
            elevation = dp(10).toFloat()
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                gravity = Gravity.BOTTOM or Gravity.END
                rightMargin = dp(12)
                bottomMargin = dp(22)
            }
        }

        desktopModeDot = View(this).apply {
            layoutParams = LinearLayout.LayoutParams(dp(7), dp(7)).apply {
                rightMargin = dp(6)
            }
        }

        desktopModeLabel = TextView(this).apply {
            textSize = 11.5f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            isAllCaps = false
            maxLines = 1
        }

        desktopModeBtn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(7), dp(11), dp(7))
            isClickable = true
            isFocusable = true
            contentDescription = "Toggle Desktop Mode"
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                dp(34)
            ).apply {
                rightMargin = dp(5)
            }
            addView(desktopModeDot)
            addView(desktopModeLabel)
            setOnClickListener {
                toggleDesktopMode()
                scheduleFloatingAutoHide()
            }
            setOnLongClickListener {
                scheduleFloatingAutoHide()
                showQuickMenuDialog()
                true
            }
        }
        updateDesktopButtonUi()

        val refreshBtn = TextView(this).apply {
            text = "↻"
            textSize = 15.5f
            setTextColor(MtiConfig.BRAND_NAVY)
            gravity = Gravity.CENTER
            contentDescription = "Refresh page (long press for menu)"
            background = GradientDrawable().apply {
                setColor(MtiConfig.BRAND_GOLD)
                shape = GradientDrawable.OVAL
                setStroke(dp(1), MtiConfig.BRAND_NAVY)
            }
            layoutParams = LinearLayout.LayoutParams(dp(34), dp(34)).apply {
                rightMargin = dp(5)
            }
            setOnClickListener {
                if (MtiNetworkHelper.isOnline(this@MainActivity)) {
                    offlineView.visibility = View.GONE
                    safeReload()
                    Toast.makeText(this@MainActivity, "Refreshing MTI…", Toast.LENGTH_SHORT).show()
                } else {
                    showOfflineState("No internet connection detected.")
                }
                scheduleFloatingAutoHide()
            }
            setOnLongClickListener {
                scheduleFloatingAutoHide()
                showQuickMenuDialog()
                true
            }
        }

        floatingControlsGroup = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            visibility = View.GONE
            alpha = 0f
            scaleX = 0.85f
            addView(desktopModeBtn)
            addView(refreshBtn)
        }

        arrowToggleBtn = TextView(this).apply {
            text = "‹"
            textSize = 21f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(MtiConfig.BRAND_GOLD)
            gravity = Gravity.CENTER
            contentDescription = "Show or hide Desktop Mode and Refresh (drag to move)"
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(MtiConfig.BRAND_NAVY, MtiConfig.BRAND_INDIGO)
            ).apply {
                shape = GradientDrawable.OVAL
                setStroke(dp(1), MtiConfig.BRAND_GOLD)
            }
            layoutParams = LinearLayout.LayoutParams(dp(36), dp(36))
            setOnLongClickListener {
                showQuickMenuDialog()
                true
            }
        }

        attachFloatingDragAndToggle(arrowToggleBtn, toggleOnClick = true)
        attachFloatingDragAndToggle(floatingBar, toggleOnClick = false)

        floatingBar.addView(floatingControlsGroup)
        floatingBar.addView(arrowToggleBtn)
        rootLayout.addView(floatingBar)

        rootLayout.addOnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
            val resized = (right - left) != (oldRight - oldLeft) || (bottom - top) != (oldBottom - oldTop)
            if (resized) {
                rootLayout.post { clampFloatingBarWithinBounds() }
            }
        }
        rootLayout.post {
            val saved = MtiConfig.getFloatingPosition(this)
            if (saved != null) {
                hasCustomFloatingPos = true
                floatingBar.x = saved.first
                floatingBar.y = saved.second
                clampFloatingBarWithinBounds()
            }
        }

        // Native offline/error fallback screen
        offlineView = MtiOfflineView(
            context = this,
            onRetry = { loadActiveServer() },
            onConfigureServer = { showServerSettingsDialog() }
        ).apply {
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }
        rootLayout.addView(offlineView)

        // Branded splash overlay
        splashView = MtiSplashView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }
        rootLayout.addView(splashView)

        setContentView(rootLayout)

        // Load saved state or start fresh directly inside the APK
        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
            splashView.dismissSmoothly()
        } else {
            loadActiveServer()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(wv: WebView) {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(wv, true)

        defaultUserAgent = wv.settings.userAgentString.orEmpty()

        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            loadWithOverviewMode = true
            useWideViewPort = true
            textZoom = 100
            displayZoomControls = false
            // Keep window.open() and target="_blank" navigation inside this single APK WebView
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        }
        applyWebViewViewportSettings(wv)

        if (MtiConfig.consumeVersionUpgrade(this)) {
            // Only clear stale HTTP response cache (false keeps cookies, localStorage & IndexedDB login intact)
            wv.clearCache(false)
            cookieManager.flush()
        }

        wv.addJavascriptInterface(MtiBridge(this, wv), "MtiAndroidApp")

        wv.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            MtiDownloadHelper.downloadViaManager(this, url, userAgent, contentDisposition, mimeType)
        }

        wv.webViewClient = MtiWebViewClient(
            activity = this,
            isDesktopMode = { desktopModeEnabled },
            onFirstLoadReady = {
                runOnUiThread {
                    mainHandler.removeCallbacks(splashTimeoutRunnable)
                    splashView.dismissSmoothly()
                }
            },
            onNetworkError = { msg ->
                runOnUiThread { showOfflineState(msg) }
            },
            onClearError = {
                runOnUiThread { offlineView.visibility = View.GONE }
            },
            onStatusUpdate = { status ->
                runOnUiThread { splashView.updateStatus(status) }
            }
        )

        wv.webChromeClient = MtiWebChromeClient(
            activity = this,
            progressBar = progressBar,
            onRequestFileChooser = { callback, params ->
                openFileChooser(callback, params)
            }
        )
    }

    fun isDesktopModeEnabled(): Boolean = desktopModeEnabled

    private fun applyWebViewViewportSettings(wv: WebView) {
        wv.settings.apply {
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(desktopModeEnabled)
            builtInZoomControls = desktopModeEnabled
            displayZoomControls = false
            userAgentString = if (desktopModeEnabled) {
                MtiConfig.buildDesktopUserAgent(defaultUserAgent)
            } else {
                MtiConfig.buildMobileUserAgent(defaultUserAgent)
            }
        }
        wv.setInitialScale(0)
    }

    private fun updateDesktopButtonUi() {
        if (!::desktopModeBtn.isInitialized) return
        if (desktopModeEnabled) {
            desktopModeBtn.background = GradientDrawable().apply {
                setColor(MtiConfig.BRAND_NAVY)
                cornerRadius = dp(18).toFloat()
                setStroke(dp(1), MtiConfig.BRAND_GOLD)
            }
            desktopModeDot.background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(0xFF22C55E.toInt())
            }
            desktopModeLabel.text = "Desktop ON"
            desktopModeLabel.setTextColor(MtiConfig.BRAND_GOLD)
        } else {
            desktopModeBtn.background = GradientDrawable().apply {
                setColor(0xFFF1F5F9.toInt())
                cornerRadius = dp(18).toFloat()
                setStroke(dp(1), 0xFFCBD5E1.toInt())
            }
            desktopModeDot.background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(0xFF64748B.toInt())
            }
            desktopModeLabel.text = "Desktop"
            desktopModeLabel.setTextColor(MtiConfig.BRAND_NAVY)
        }
    }

    fun toggleDesktopMode() {
        desktopModeEnabled = !desktopModeEnabled
        MtiConfig.setDesktopMode(this, desktopModeEnabled)
        applyWebViewViewportSettings(webView)
        updateDesktopButtonUi()
        MtiWebViewClient.injectViewportMode(webView, desktopModeEnabled)

        val currentUrl = webView.url
        if (!currentUrl.isNullOrBlank() && !MtiConfig.isAuthHandshakeUrl(currentUrl)) {
            safeReload()
        } else if (MtiNetworkHelper.isOnline(this)) {
            loadActiveServer()
        }
        val msg = if (desktopModeEnabled) {
            "Desktop Mode enabled (pinch to zoom)"
        } else {
            "Switched back to Mobile View"
        }
        Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun attachFloatingDragAndToggle(target: View, toggleOnClick: Boolean) {
        val touchSlop = ViewConfiguration.get(this).scaledTouchSlop
        var downRawX = 0f
        var downRawY = 0f
        var startBarX = 0f
        var startBarY = 0f
        var dragging = false
        var downTime = 0L

        target.setOnTouchListener { _, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downRawX = event.rawX
                    downRawY = event.rawY
                    startBarX = floatingBar.x
                    startBarY = floatingBar.y
                    dragging = false
                    downTime = event.eventTime
                    if (floatingExpanded) {
                        mainHandler.removeCallbacks(autoHideFloatingRunnable)
                    }
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - downRawX
                    val dy = event.rawY - downRawY
                    if (!dragging && (kotlin.math.abs(dx) > touchSlop || kotlin.math.abs(dy) > touchSlop)) {
                        dragging = true
                    }
                    if (dragging) {
                        hasCustomFloatingPos = true
                        floatingBar.x = clampFloatingX(startBarX + dx)
                        floatingBar.y = clampFloatingY(startBarY + dy)
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (dragging) {
                        val clampedX = clampFloatingX(floatingBar.x)
                        val clampedY = clampFloatingY(floatingBar.y)
                        floatingBar.x = clampedX
                        floatingBar.y = clampedY
                        MtiConfig.setFloatingPosition(this, clampedX, clampedY)
                        if (floatingExpanded) {
                            scheduleFloatingAutoHide()
                        }
                    } else if (toggleOnClick) {
                        val pressDuration = event.eventTime - downTime
                        if (pressDuration >= ViewConfiguration.getLongPressTimeout()) {
                            showQuickMenuDialog()
                        } else {
                            if (floatingExpanded) {
                                collapseFloatingControls()
                            } else {
                                expandFloatingControls()
                            }
                        }
                    } else if (floatingExpanded) {
                        scheduleFloatingAutoHide()
                    }
                    true
                }
                MotionEvent.ACTION_CANCEL -> {
                    if (floatingExpanded) {
                        scheduleFloatingAutoHide()
                    }
                    true
                }
                else -> false
            }
        }
    }

    private fun clampFloatingX(candidateX: Float): Float {
        val margin = dp(8).toFloat()
        val maxX = (rootLayout.width - floatingBar.width - margin).coerceAtLeast(margin)
        return candidateX.coerceIn(margin, maxX)
    }

    private fun clampFloatingY(candidateY: Float): Float {
        val margin = dp(10).toFloat()
        val maxY = (rootLayout.height - floatingBar.height - margin).coerceAtLeast(margin)
        return candidateY.coerceIn(margin, maxY)
    }

    private fun clampFloatingBarWithinBounds() {
        if (!::floatingBar.isInitialized || rootLayout.width <= 0 || rootLayout.height <= 0) return
        if (hasCustomFloatingPos) {
            floatingBar.x = clampFloatingX(floatingBar.x)
            floatingBar.y = clampFloatingY(floatingBar.y)
        }
    }

    private fun scheduleFloatingAutoHide() {
        mainHandler.removeCallbacks(autoHideFloatingRunnable)
        if (floatingExpanded) {
            mainHandler.postDelayed(autoHideFloatingRunnable, FLOATING_AUTO_HIDE_MS)
        }
    }

    private fun expandFloatingControls() {
        if (!::floatingControlsGroup.isInitialized || floatingExpanded) return
        floatingExpanded = true
        val prevRightEdge = floatingBar.x + floatingBar.width
        floatingControlsGroup.visibility = View.VISIBLE
        floatingControlsGroup.animate().cancel()
        floatingControlsGroup.alpha = 0f
        floatingControlsGroup.scaleX = 0.85f
        floatingControlsGroup.scaleY = 0.9f
        floatingControlsGroup.animate()
            .alpha(1f)
            .scaleX(1f)
            .scaleY(1f)
            .setDuration(200L)
            .start()
        arrowToggleBtn.text = "›"
        floatingBar.post {
            if (hasCustomFloatingPos) {
                val targetX = clampFloatingX(prevRightEdge - floatingBar.width)
                floatingBar.x = targetX
                floatingBar.y = clampFloatingY(floatingBar.y)
            }
        }
        scheduleFloatingAutoHide()
    }

    private fun collapseFloatingControls() {
        if (!::floatingControlsGroup.isInitialized || !floatingExpanded) return
        mainHandler.removeCallbacks(autoHideFloatingRunnable)
        floatingExpanded = false
        val prevRightEdge = floatingBar.x + floatingBar.width
        arrowToggleBtn.text = "‹"
        floatingControlsGroup.animate().cancel()
        floatingControlsGroup.animate()
            .alpha(0f)
            .scaleX(0.82f)
            .scaleY(0.9f)
            .setDuration(170L)
            .withEndAction {
                if (!floatingExpanded) {
                    floatingControlsGroup.visibility = View.GONE
                    floatingBar.post {
                        if (hasCustomFloatingPos) {
                            val targetX = clampFloatingX(prevRightEdge - floatingBar.width)
                            floatingBar.x = targetX
                            floatingBar.y = clampFloatingY(floatingBar.y)
                            MtiConfig.setFloatingPosition(this@MainActivity, floatingBar.x, floatingBar.y)
                        }
                    }
                }
            }
            .start()
    }

    fun loadUrlInApp(url: String) {
        runOnUiThread {
            offlineView.visibility = View.GONE
            webView.loadUrl(url)
        }
    }

    private fun loadActiveServer() {
        val baseUrl = MtiConfig.getServerUrl(this)
        if (!MtiNetworkHelper.isOnline(this)) {
            showOfflineState("No internet connection. Connect to Wi-Fi or mobile data and tap Retry.")
            splashView.dismissSmoothly()
            return
        }
        val existingCookies = CookieManager.getInstance().getCookie(baseUrl).orEmpty()
        val hasAuthCookie = existingCookies.contains("__SECURE-aistudio_auth_token=")
        val targetUrl = MtiConfig.buildBootstrapUrl(baseUrl, hasAuthCookie)

        offlineView.visibility = View.GONE
        splashView.visibility = View.VISIBLE
        splashView.alpha = 1f
        splashView.updateStatus("Connecting to Maliha Travels International…")

        // Safety timer guarantees splash screen never blocks the user forever
        mainHandler.removeCallbacks(splashTimeoutRunnable)
        mainHandler.postDelayed(splashTimeoutRunnable, SPLASH_SAFETY_TIMEOUT_MS)

        webView.loadUrl(targetUrl)
    }

    private fun safeReload() {
        MtiWebViewClient.syncSessionToNative(webView)
        CookieManager.getInstance().flush()
        mainHandler.postDelayed({
            if (::webView.isInitialized) {
                webView.reload()
            }
        }, 80L)
    }

    private fun showOfflineState(message: String) {
        offlineView.setErrorMessage(message)
        offlineView.visibility = View.VISIBLE
    }

    private fun showQuickMenuDialog() {
        val desktopToggleTitle = if (desktopModeEnabled) {
            "Switch to Mobile Mode"
        } else {
            "Switch to Desktop Mode"
        }
        val items = arrayOf(
            "Reload Page",
            desktopToggleTitle,
            "Go to Home",
            "Print / Save as PDF",
            "Change Server URL",
            "Reset to Default Server",
            "Open Current Page in Browser",
            "App Info (v${MtiConfig.VERSION_NAME})"
        )
        AlertDialog.Builder(this)
            .setTitle(MtiConfig.APP_NAME)
            .setItems(items) { _, which ->
                when (which) {
                    0 -> safeReload()
                    1 -> toggleDesktopMode()
                    2 -> loadActiveServer()
                    3 -> MtiDownloadHelper.printWebView(this, webView, webView.title ?: MtiConfig.APP_NAME)
                    4 -> showServerSettingsDialog()
                    5 -> {
                        MtiConfig.resetServerUrl(this)
                        Toast.makeText(this, "Reset to live MTI server", Toast.LENGTH_SHORT).show()
                        loadActiveServer()
                    }
                    6 -> {
                        val current = webView.url ?: MtiConfig.getServerUrl(this)
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(current)))
                        } catch (_: Exception) {
                            Toast.makeText(this, "No browser app found", Toast.LENGTH_SHORT).show()
                        }
                    }
                    7 -> AlertDialog.Builder(this)
                        .setTitle("MTI Android App")
                        .setMessage(
                            "App: ${MtiConfig.APP_NAME}\n" +
                                "Package: ${MtiConfig.PACKAGE_NAME}\n" +
                                "Version: ${MtiConfig.VERSION_NAME} (${MtiConfig.VERSION_CODE})\n" +
                                "View Mode: ${if (desktopModeEnabled) "Desktop (1280px)" else "Mobile"}\n" +
                                "Built with: Native Kotlin (.kt)\n" +
                                "Server: ${MtiConfig.getServerUrl(this)}"
                        )
                        .setPositiveButton("OK", null)
                        .show()
                }
            }
            .setNegativeButton("Close", null)
            .show()
    }

    fun showServerSettingsDialog() {
        val input = EditText(this).apply {
            inputType = InputType.TYPE_TEXT_VARIATION_URI
            setText(MtiConfig.getServerUrl(this@MainActivity))
            setSingleLine(true)
            hint = "https://malihatravels.com/"
        }
        val wrapper = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val pad = dp(20)
            setPadding(pad, dp(10), pad, dp(4))
            addView(input)
        }
        AlertDialog.Builder(this)
            .setTitle("MTI Server URL")
            .setMessage("Enter your live MTI web server URL (Shared URL, Dev URL, or custom domain):")
            .setView(wrapper)
            .setPositiveButton("Save & Open") { _, _ ->
                val saved = MtiConfig.setServerUrl(this, input.text.toString())
                Toast.makeText(this, "Connected to $saved", Toast.LENGTH_SHORT).show()
                loadActiveServer()
            }
            .setNeutralButton("Use Live Shared") { _, _ ->
                MtiConfig.setServerUrl(this, MtiConfig.DEFAULT_SERVER_URL)
                loadActiveServer()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun openFileChooser(
        callback: ValueCallback<Array<Uri>>,
        params: WebChromeClient.FileChooserParams
    ): Boolean {
        filePathCallback?.onReceiveValue(null)
        filePathCallback = callback
        return try {
            val intent = params.createIntent()
            startActivityForResult(intent, REQ_FILE_CHOOSER)
            true
        } catch (_: Exception) {
            try {
                val fallback = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/*", "application/pdf"))
                }
                startActivityForResult(Intent.createChooser(fallback, "Select Slip / Document"), REQ_FILE_CHOOSER)
                true
            } catch (_: Exception) {
                filePathCallback = null
                Toast.makeText(this, "Cannot open file picker", Toast.LENGTH_SHORT).show()
                false
            }
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_FILE_CHOOSER) {
            val results: Array<Uri>? = WebChromeClient.FileChooserParams.parseResult(resultCode, data)
            filePathCallback?.onReceiveValue(results)
            filePathCallback = null
        }
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            if (offlineView.visibility == View.VISIBLE && webView.canGoBack()) {
                offlineView.visibility = View.GONE
                webView.goBack()
                return true
            }
            if (webView.canGoBack()) {
                webView.goBack()
                return true
            }
            val now = System.currentTimeMillis()
            if (now - lastBackPressMs < 2000L) {
                finish()
            } else {
                lastBackPressMs = now
                Toast.makeText(this, "Press back again to exit MTI", Toast.LENGTH_SHORT).show()
            }
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        CookieManager.getInstance().flush()
    }

    override fun onPause() {
        MtiWebViewClient.syncSessionToNative(webView)
        CookieManager.getInstance().flush()
        webView.onPause()
        super.onPause()
    }

    override fun onStop() {
        MtiWebViewClient.syncSessionToNative(webView)
        CookieManager.getInstance().flush()
        super.onStop()
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(splashTimeoutRunnable)
        mainHandler.removeCallbacks(autoHideFloatingRunnable)
        CookieManager.getInstance().flush()
        filePathCallback?.onReceiveValue(null)
        webView.destroy()
        super.onDestroy()
    }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()
}

package com.malihatravels.app

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView

/**
 * Branded MTI launch splash overlay built in pure Kotlin.
 * Fades out smoothly once the web platform renders.
 */
class MtiSplashView(context: Context) : LinearLayout(context) {
    private val statusText: TextView

    init {
        orientation = VERTICAL
        gravity = Gravity.CENTER
        val pad = dp(32)
        setPadding(pad, pad, pad, pad)
        background = GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(MtiConfig.BRAND_NAVY_DARK, MtiConfig.BRAND_NAVY, MtiConfig.BRAND_INDIGO)
        )
        elevation = dp(24).toFloat()

        // Rounded logo badge
        val logoFrame = LinearLayout(context).apply {
            gravity = Gravity.CENTER
            val framePad = dp(12)
            setPadding(framePad, framePad, framePad, framePad)
            background = GradientDrawable().apply {
                setColor(Color.WHITE)
                cornerRadius = dp(28).toFloat()
                setStroke(dp(3), MtiConfig.BRAND_GOLD)
            }
            elevation = dp(12).toFloat()
        }
        val logo = ImageView(context).apply {
            setImageResource(R.mipmap.ic_launcher)
            scaleType = ImageView.ScaleType.FIT_CENTER
            layoutParams = LayoutParams(dp(96), dp(96))
        }
        logoFrame.addView(logo)
        addView(logoFrame)

        // Brand badge pill
        val badge = TextView(context).apply {
            text = "MTI  ·  ANDROID APP v${MtiConfig.VERSION_NAME}"
            setTextColor(MtiConfig.BRAND_NAVY)
            textSize = 10.5f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(14), dp(5), dp(14), dp(5))
            background = GradientDrawable().apply {
                setColor(MtiConfig.BRAND_GOLD)
                cornerRadius = dp(99).toFloat()
            }
            layoutParams = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(22)
            }
        }
        addView(badge)

        val title = TextView(context).apply {
            text = "Maliha Travels International"
            setTextColor(Color.WHITE)
            textSize = 22f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(14)
            }
        }
        addView(title)

        val subtitle = TextView(context).apply {
            text = "Flights · Hotels · Tours · Visa · Gift Cards\nWallet · Payment Gateways · B2B · Admin"
            setTextColor(0xFFD6E4FF.toInt())
            textSize = 12.5f
            gravity = Gravity.CENTER
            setLineSpacing(dp(4).toFloat(), 1f)
            layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(8)
            }
        }
        addView(subtitle)

        val spinner = ProgressBar(context).apply {
            isIndeterminate = true
            layoutParams = LayoutParams(dp(38), dp(38)).apply {
                topMargin = dp(30)
            }
        }
        addView(spinner)

        statusText = TextView(context).apply {
            text = "Connecting to live MTI platform…"
            setTextColor(0xFF93C5FD.toInt())
            textSize = 12f
            gravity = Gravity.CENTER
            layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(12)
            }
        }
        addView(statusText)
    }

    fun updateStatus(message: String) {
        statusText.text = message
    }

    fun dismissSmoothly() {
        if (visibility != View.VISIBLE) return
        animate()
            .alpha(0f)
            .setDuration(280L)
            .withEndAction {
                visibility = View.GONE
            }
            .start()
    }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()
}

package com.malihatravels.app

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Pure Kotlin offline / connection error screen with Retry, Server URL switcher,
 * and direct MTI phone/WhatsApp support shortcuts.
 */
class MtiOfflineView(
    context: Context,
    private val onRetry: () -> Unit,
    private val onConfigureServer: () -> Unit
) : LinearLayout(context) {
    private val detailText: TextView

    init {
        orientation = VERTICAL
        gravity = Gravity.CENTER
        val pad = dp(28)
        setPadding(pad, pad, pad, pad)
        background = GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(MtiConfig.BRAND_SURFACE, Color.WHITE)
        )

        val card = LinearLayout(context).apply {
            orientation = VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            val cPad = dp(24)
            setPadding(cPad, cPad, cPad, cPad)
            background = GradientDrawable().apply {
                setColor(Color.WHITE)
                cornerRadius = dp(22).toFloat()
                setStroke(dp(1), 0xFFD9E2FF.toInt())
            }
            elevation = dp(6).toFloat()
            layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)
        }

        val iconCircle = TextView(context).apply {
            text = "!"
            textSize = 26f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(MtiConfig.BRAND_NAVY)
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                setColor(MtiConfig.BRAND_GOLD)
                shape = GradientDrawable.OVAL
            }
            layoutParams = LayoutParams(dp(58), dp(58))
        }
        card.addView(iconCircle)

        val heading = TextView(context).apply {
            text = "Connection Needed"
            textSize = 20f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(MtiConfig.BRAND_NAVY)
            gravity = Gravity.CENTER
            layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(16)
            }
        }
        card.addView(heading)

        detailText = TextView(context).apply {
            text = "Unable to reach Maliha Travels International right now. Please check your internet connection and tap Retry."
            textSize = 13f
            setTextColor(0xFF475569.toInt())
            gravity = Gravity.CENTER
            setLineSpacing(dp(4).toFloat(), 1f)
            layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(8)
            }
        }
        card.addView(detailText)

        val retryBtn = Button(context).apply {
            text = "Retry Connection"
            isAllCaps = false
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(MtiConfig.BRAND_NAVY)
            background = GradientDrawable().apply {
                setColor(MtiConfig.BRAND_GOLD)
                cornerRadius = dp(14).toFloat()
            }
            layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, dp(48)).apply {
                topMargin = dp(20)
            }
            setOnClickListener { onRetry() }
        }
        card.addView(retryBtn)

        val serverBtn = Button(context).apply {
            text = "Change Server URL"
            isAllCaps = false
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                setColor(MtiConfig.BRAND_NAVY)
                cornerRadius = dp(14).toFloat()
            }
            layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, dp(46)).apply {
                topMargin = dp(10)
            }
            setOnClickListener { onConfigureServer() }
        }
        card.addView(serverBtn)

        val supportRow = LinearLayout(context).apply {
            orientation = HORIZONTAL
            gravity = Gravity.CENTER
            layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(14)
            }
        }

        val callBtn = Button(context).apply {
            text = "Call MTI"
            isAllCaps = false
            textSize = 12f
            setTextColor(MtiConfig.BRAND_NAVY)
            background = GradientDrawable().apply {
                setColor(0xFFEFF6FF.toInt())
                cornerRadius = dp(12).toFloat()
                setStroke(dp(1), 0xFFBFDBFE.toInt())
            }
            layoutParams = LayoutParams(0, dp(42), 1f).apply {
                marginEnd = dp(6)
            }
            setOnClickListener {
                try {
                    context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:${MtiConfig.SUPPORT_PHONE}")))
                } catch (_: Exception) {
                }
            }
        }

        val waBtn = Button(context).apply {
            text = "WhatsApp"
            isAllCaps = false
            textSize = 12f
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                setColor(MtiConfig.BRAND_EMERALD)
                cornerRadius = dp(12).toFloat()
            }
            layoutParams = LayoutParams(0, dp(42), 1f).apply {
                marginStart = dp(6)
            }
            setOnClickListener {
                try {
                    val clean = MtiConfig.SUPPORT_WHATSAPP.replace("+", "")
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/$clean")))
                } catch (_: Exception) {
                }
            }
        }
        supportRow.addView(callBtn)
        supportRow.addView(waBtn)
        card.addView(supportRow)

        addView(card)
    }

    fun setErrorMessage(message: String) {
        detailText.text = message
    }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()
}

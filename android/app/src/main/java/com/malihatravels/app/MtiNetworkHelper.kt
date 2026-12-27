package com.malihatravels.app

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities

/**
 * Checks whether the Android device currently has an active internet transport.
 * Uses NET_CAPABILITY_INTERNET without blocking on slow validation checks so
 * mobile carriers, Wi-Fi hotspots, and VPNs connect reliably.
 */
object MtiNetworkHelper {
    fun isOnline(context: Context): Boolean {
        return try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return true
            val network = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(network) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } catch (_: Exception) {
            true
        }
    }
}

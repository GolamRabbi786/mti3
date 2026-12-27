package com.malihatravels.app

import android.app.DownloadManager
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.webkit.WebView
import android.widget.Toast
import java.io.File
import java.io.FileOutputStream

/**
 * Handles native Android file downloads (E-Ticket PDFs, Hotel Vouchers, Deposit
 * Receipts, Bookings CSV, APK updates) and Android PrintManager PDF export.
 */
object MtiDownloadHelper {

    fun downloadViaManager(
        context: Context,
        url: String,
        userAgent: String,
        contentDisposition: String?,
        mimeType: String?
    ) {
        if (url.startsWith("data:", ignoreCase = true)) {
            saveDataUri(context, url, null, mimeType)
            return
        }
        try {
            val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
            val request = DownloadManager.Request(Uri.parse(url)).apply {
                if (!mimeType.isNullOrBlank()) setMimeType(mimeType)
                addRequestHeader("User-Agent", userAgent)
                val cookies = CookieManager.getInstance().getCookie(url)
                if (!cookies.isNullOrBlank()) {
                    addRequestHeader("Cookie", cookies)
                }
                setTitle(fileName)
                setDescription("Downloading from ${MtiConfig.APP_NAME}")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
                setAllowedOverMetered(true)
                setAllowedOverRoaming(true)
            }
            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.enqueue(request)
            Toast.makeText(context, "Downloading $fileName…", Toast.LENGTH_LONG).show()
        } catch (ex: Exception) {
            Toast.makeText(
                context,
                "Download failed: ${ex.message ?: "Unable to start download"}",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    fun saveDataUri(
        context: Context,
        dataUri: String,
        suggestedName: String?,
        fallbackMime: String?
    ) {
        try {
            val commaIndex = dataUri.indexOf(',')
            if (commaIndex <= 0) {
                Toast.makeText(context, "Invalid file data.", Toast.LENGTH_SHORT).show()
                return
            }
            val meta = dataUri.substring(5, commaIndex)
            val payload = dataUri.substring(commaIndex + 1)
            val mime = meta.substringBefore(';').ifBlank { fallbackMime ?: "application/octet-stream" }
            val isBase64 = meta.contains(";base64", ignoreCase = true)
            val bytes = if (isBase64) {
                Base64.decode(payload, Base64.DEFAULT)
            } else {
                Uri.decode(payload).toByteArray(Charsets.UTF_8)
            }
            val ext = extensionForMime(mime)
            val cleanName = sanitizeFileName(
                suggestedName?.takeIf { it.isNotBlank() } ?: "MTI-Document-${System.currentTimeMillis()}.$ext"
            )
            writeBytesToDownloads(context, cleanName, mime, bytes)
        } catch (ex: Exception) {
            Toast.makeText(
                context,
                "Could not save file: ${ex.message ?: "Error"}",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    fun saveBase64File(
        context: Context,
        base64Data: String,
        fileName: String,
        mimeType: String
    ) {
        try {
            val raw = if (base64Data.contains(',')) base64Data.substringAfter(',') else base64Data
            val bytes = Base64.decode(raw, Base64.DEFAULT)
            val cleanName = sanitizeFileName(fileName.ifBlank { "MTI-File-${System.currentTimeMillis()}.pdf" })
            val resolvedMime = mimeType.ifBlank { "application/octet-stream" }
            writeBytesToDownloads(context, cleanName, resolvedMime, bytes)
        } catch (ex: Exception) {
            Toast.makeText(
                context,
                "Could not save $fileName: ${ex.message ?: "Error"}",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    private fun writeBytesToDownloads(
        context: Context,
        fileName: String,
        mimeType: String,
        bytes: ByteArray
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                put(MediaStore.Downloads.MIME_TYPE, mimeType)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("MediaStore returned null URI")
            resolver.openOutputStream(uri)?.use { out ->
                out.write(bytes)
                out.flush()
            }
            values.clear()
            values.put(MediaStore.Downloads.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
        } else {
            @Suppress("DEPRECATION")
            val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
            if (!dir.exists()) dir.mkdirs()
            val outFile = File(dir, fileName)
            FileOutputStream(outFile).use { out ->
                out.write(bytes)
                out.flush()
            }
        }
        Toast.makeText(context, "Saved to Downloads: $fileName", Toast.LENGTH_LONG).show()
    }

    fun printWebView(context: Context, webView: WebView, jobTitle: String) {
        try {
            val printManager = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager
                ?: return
            val adapter = webView.createPrintDocumentAdapter(jobTitle.ifBlank { MtiConfig.APP_NAME })
            printManager.print(
                jobTitle.ifBlank { "MTI E-Ticket / Receipt" },
                adapter,
                PrintAttributes.Builder()
                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                    .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                    .build()
            )
        } catch (ex: Exception) {
            Toast.makeText(context, "Unable to open print preview: ${ex.message}", Toast.LENGTH_SHORT).show()
        }
    }

    private fun sanitizeFileName(name: String): String {
        return name.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(100)
    }

    private fun extensionForMime(mime: String): String {
        val m = mime.lowercase()
        return when {
            m.contains("pdf") -> "pdf"
            m.contains("csv") -> "csv"
            m.contains("png") -> "png"
            m.contains("jpeg") || m.contains("jpg") -> "jpg"
            m.contains("android.package-archive") -> "apk"
            m.contains("json") -> "json"
            m.contains("plain") -> "txt"
            else -> "bin"
        }
    }
}

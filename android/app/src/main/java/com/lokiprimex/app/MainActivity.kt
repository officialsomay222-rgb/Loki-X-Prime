package com.lokiprimex.app

import android.Manifest
import android.annotation.SuppressLint
import android.annotation.TargetApi
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.Settings
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.updatePadding

class MainActivity : ComponentActivity() {
    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private val FILE_CHOOSER_RESULT_CODE = 1
    private val BASE_URL = "https://loki-x-prime.vercel.app"

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        configureSystemBars()
        requestAudioPermissions()

        val darkBg = Color.parseColor("#08080c")

        // Wrap WebView in a FrameLayout so system bar & keyboard insets physically push
        // the WebView cleanly below the status bar and above the 3-button nav bar / keyboard.
        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(darkBg)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        webView = WebView(this).apply {
            setBackgroundColor(darkBg)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                useWideViewPort = true
                setSupportZoom(false)
                allowFileAccess = true
                allowContentAccess = true
                mediaPlaybackRequiresUserGesture = false
            }

            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            overScrollMode = View.OVER_SCROLL_NEVER

            addJavascriptInterface(WebAppInterface(this@MainActivity), "AndroidNative")

            webViewClient = WebViewClient()
            webChromeClient = object : WebChromeClient() {
                @TargetApi(Build.VERSION_CODES.LOLLIPOP)
                override fun onPermissionRequest(request: PermissionRequest) {
                    request.grant(request.resources)
                }

                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    if (fileUploadCallback != null) {
                        fileUploadCallback?.onReceiveValue(null)
                        fileUploadCallback = null
                    }

                    fileUploadCallback = filePathCallback

                    val intent = fileChooserParams?.createIntent()
                    if (intent == null) {
                        fileUploadCallback = null
                        return false
                    }
                    try {
                        @Suppress("DEPRECATION")
                        startActivityForResult(intent, FILE_CHOOSER_RESULT_CODE)
                    } catch (e: Exception) {
                        fileUploadCallback = null
                        return false
                    }

                    return true
                }
            }

            loadUrl(resolveLaunchUrl(intent))
        }

        rootContainer.addView(webView)
        setContentView(rootContainer)
        setupContainerInsets()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })
    }

    private fun dpToPx(dp: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            dp.toFloat(),
            resources.displayMetrics
        ).toInt()
    }

    private fun configureSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val darkBg = Color.parseColor("#08080c")
        window.decorView.setBackgroundColor(darkBg)
        @Suppress("DEPRECATION")
        window.statusBarColor = darkBg
        @Suppress("DEPRECATION")
        window.navigationBarColor = darkBg

        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false
    }

    private fun setupContainerInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val systemBars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars())
            val cutout = windowInsets.getInsets(WindowInsetsCompat.Type.displayCutout())
            val ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime())

            val topInset = maxOf(systemBars.top, cutout.top)
            val leftInset = maxOf(systemBars.left, cutout.left)
            val rightInset = maxOf(systemBars.right, cutout.right)

            // Keep 4px (4dp) breathing room above the keyboard when open,
            // and stay completely above the 3-button / gesture nav bar when closed.
            val imeVisible = ime.bottom > systemBars.bottom
            val bottomInset = if (imeVisible) {
                ime.bottom + dpToPx(4)
            } else {
                systemBars.bottom
            }

            view.updatePadding(
                left = leftInset,
                top = topInset,
                right = rightInset,
                bottom = bottomInset
            )
            windowInsets
        }
        ViewCompat.requestApplyInsets(rootContainer)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val targetUrl = resolveLaunchUrl(intent)
        if (::webView.isInitialized) {
            webView.loadUrl(targetUrl)
        }
    }

    private fun resolveLaunchUrl(intent: Intent?): String {
        if (intent == null) return BASE_URL

        return when (intent.action) {
            Intent.ACTION_SEND -> {
                val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
                if (sharedText.isNotBlank()) {
                    "$BASE_URL/?share=true&text=${Uri.encode(sharedText)}"
                } else {
                    BASE_URL
                }
            }
            Intent.ACTION_VIEW -> {
                val data = intent.data
                if (data != null && data.scheme == "lokiprime") {
                    val actionParam = data.getQueryParameter("action") ?: "ask"
                    val sourceParam = data.getQueryParameter("source") ?: "deep_link"
                    "$BASE_URL/?action=${Uri.encode(actionParam)}&source=${Uri.encode(sourceParam)}"
                } else {
                    BASE_URL
                }
            }
            else -> BASE_URL
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == FILE_CHOOSER_RESULT_CODE) {
            if (fileUploadCallback == null) {
                @Suppress("DEPRECATION")
                super.onActivityResult(requestCode, resultCode, data)
                return
            }

            var results: Array<Uri>? = null
            if (resultCode == Activity.RESULT_OK) {
                if (data != null) {
                    val dataString = data.dataString
                    if (dataString != null) {
                        results = arrayOf(Uri.parse(dataString))
                    }
                }
            }

            fileUploadCallback?.onReceiveValue(results)
            fileUploadCallback = null
        } else {
            @Suppress("DEPRECATION")
            super.onActivityResult(requestCode, resultCode, data)
        }
    }

    private fun requestAudioPermissions() {
        val permissions = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            permissions.add(Manifest.permission.RECORD_AUDIO)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_IMAGES) != PackageManager.PERMISSION_GRANTED) {
                permissions.add(Manifest.permission.READ_MEDIA_IMAGES)
            }
        } else {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                permissions.add(Manifest.permission.READ_EXTERNAL_STORAGE)
            }
        }

        if (permissions.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, permissions.toTypedArray(), 101)
        }
    }
}

class WebAppInterface(private val mContext: Context) {
    @JavascriptInterface
    fun showToast(message: String) {
        Toast.makeText(mContext, message, Toast.LENGTH_SHORT).show()
    }

    @JavascriptInterface
    fun openAssistantSettings() {
        try {
            val intent = Intent(Settings.ACTION_VOICE_INPUT_SETTINGS).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            mContext.startActivity(intent)
        } catch (e: Exception) {
            Toast.makeText(mContext, "Open Settings > Default Apps > Digital Assistant", Toast.LENGTH_LONG).show()
        }
    }

    @JavascriptInterface
    fun closeAssistant() {
        if (mContext is Activity) {
            mContext.runOnUiThread {
                mContext.finish()
            }
        }
    }

    @JavascriptInterface
    fun openFullApp() {
        try {
            val intent = Intent(mContext, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            mContext.startActivity(intent)
            if (mContext is AssistantActivity) {
                mContext.runOnUiThread {
                    mContext.finish()
                }
            }
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun hapticTap() {
        try {
            @Suppress("DEPRECATION")
            val vibrator = mContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createOneShot(18, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(18)
            }
        } catch (_: Exception) {
        }
    }
}

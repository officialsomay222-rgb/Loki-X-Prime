package com.lokiprimex.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

/**
 * Home screen quick-access bar widget for Loki X Prime.
 * Provides one-tap Ask, Voice Live, and Image Studio launches.
 */
class LokiQuickWidget : AppWidgetProvider() {
    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
    }

    private fun updateAppWidget(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int
    ) {
        val views = RemoteViews(context.packageName, R.layout.widget_loki_quick)

        views.setOnClickPendingIntent(
            R.id.widget_root,
            createLaunchIntent(context, "ask", 1001)
        )
        views.setOnClickPendingIntent(
            R.id.widget_ask_text,
            createLaunchIntent(context, "ask", 1001)
        )
        views.setOnClickPendingIntent(
            R.id.widget_btn_voice,
            createLaunchIntent(context, "voice", 1002)
        )
        views.setOnClickPendingIntent(
            R.id.widget_btn_image,
            createLaunchIntent(context, "image", 1003)
        )

        appWidgetManager.updateAppWidget(appWidgetId, views)
    }

    private fun createLaunchIntent(context: Context, action: String, requestCode: Int): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            this.action = Intent.ACTION_VIEW
            data = Uri.parse("lokiprime://open?action=$action&source=widget")
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}

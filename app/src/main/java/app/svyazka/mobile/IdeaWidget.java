package app.svyazka.mobile;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.widget.RemoteViews;

public class IdeaWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context ctx, AppWidgetManager manager, int[] ids) {
        Intent launch = new Intent(ctx, MainActivity.class).setAction("app.svyazka.NEW");
        PendingIntent click = PendingIntent.getActivity(ctx, 1, launch, PendingIntent.FLAG_IMMUTABLE);
        RemoteViews view = new RemoteViews(ctx.getPackageName(), R.layout.widget);
        view.setOnClickPendingIntent(R.id.record, click);
        for (int id : ids) manager.updateAppWidget(id, view);
    }
}

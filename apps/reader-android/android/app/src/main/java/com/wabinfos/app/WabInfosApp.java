package com.wabinfos.app;

import android.app.Application;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;

public class WabInfosApp extends Application {

    public static final String CHANNEL_ID = "wabinfos_notifications";
    /** Messages de chat : canal distinct, donc réglages de silence et de son indépendants. */
    public static final String CHAT_CHANNEL_ID = "wabredaction_chat";

    public static boolean isRedactionApp(android.content.Context context) {
        return "com.wabinfos.redaction".equals(context.getPackageName());
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        if (isRedactionApp(this)) {
            createChatNotificationChannel();
        } else {
            WabInfosFcmInit.subscribeToDefaultTopics();
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Actualités Wab-infos",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Notifications de nouvelles publications sur Wab-infos");
            channel.enableLights(true);
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0, 250, 150, 250});
            channel.setShowBadge(true);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    /** Canal des messages de chat (APK Rédaction uniquement). */
    private void createChatNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHAT_CHANNEL_ID,
                    "Messages de la rédaction",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Messages et conversations de l’espace rédaction et RH");
            channel.enableLights(true);
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0, 120, 80, 120});
            channel.setShowBadge(true);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }
}

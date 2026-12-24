package com.wabinfos.app;

import android.app.Notification;
import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.Shader;
import android.graphics.BitmapShader;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.graphics.drawable.IconCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Notifications des messages de chat (Rédaction / RH), rendu de type WhatsApp.
 *
 * Le serveur envoie ces messages en *données seules* (aucun bloc `notification`) : c'est
 * ce service qui construit et affiche la notification. Ils arrivent même si l'app est
 * ouverte, ce qui évite aussi un doublon entre le service worker et le natif.
 *
 * Rend les informations déjà présentes dans le message : nom, groupe, texte, heure et
 * photo de profil. Aucune donnée RH supplémentaire n'est lue côté téléphone.
 *
 * Si le message contient malgré tout un bloc `notification` (autre serveur, ancien
 * binaire), la logique d'origine (petite icône, grande image) est conservée.
 */
public class FcmService extends FirebaseMessagingService {

    /** Conversations retenues pour un même fil (au-delà, les plus anciennes sont oubliées). */
    private static final int HISTORY_LIMIT = 32;
    private static final Map<String, List<ChatEntry>> chatHistory =
            new LinkedHashMap<String, List<ChatEntry>>() {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, List<ChatEntry>> eldest) {
                    return size() > HISTORY_LIMIT;
                }
            };

    /** Message du fil : l'expéditeur (avec sa photo) et son texte. */
    private static final class ChatEntry {
        final Person person;
        final String text;
        final long when;

        ChatEntry(Person person, String text, long when) {
            this.person = person;
            this.text = text;
            this.when = when;
        }
    }

    @Override
    public void onNewToken(String token) {
        super.onNewToken(token);
        // Les abonnements lecteurs sont gérés par sujet ("all_users"/"news") ;
        // le jeton des éditeurs est enregistré par l'application elle-même.
    }

    @Override
    public void onMessageReceived(RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);

        Map<String, String> data = remoteMessage.getData();
        if ("1".equals(data.get("chat")) || "chat".equals(data.get("kind"))) {
            showChatMessage(remoteMessage);
            return;
        }

        String title = isRedactionApp() ? "Wab Rédaction" : "Wab-infos";
        String body = "";
        String clickUrl = BuildConfig.SITE_URL;
        String imageUrl = null;

        if (remoteMessage.getNotification() != null) {
            if (remoteMessage.getNotification().getTitle() != null) {
                title = remoteMessage.getNotification().getTitle();
            }
            if (remoteMessage.getNotification().getBody() != null) {
                body = remoteMessage.getNotification().getBody();
            }
            if (remoteMessage.getNotification().getImageUrl() != null) {
                imageUrl = remoteMessage.getNotification().getImageUrl().toString();
            }
        }
        if (data.containsKey("url")) {
            clickUrl = data.get("url");
        }
        clickUrl = absoluteUrl(clickUrl);
        if (imageUrl == null && data.containsKey("image")) {
            imageUrl = data.get("image");
        }

        showNotification(title, body, clickUrl, imageUrl);
    }

    /* ------------------------------------------------------------------ chat */

    private void showChatMessage(RemoteMessage remoteMessage) {
        Map<String, String> data = remoteMessage.getData();
        String title = clean(data.get("title"), isRedactionApp() ? "Wab Rédaction" : "Message");
        String body = clean(data.get("body"), "Nouveau message");
        // Texte du message seul (la mention « X répond à Y » ne sert qu'à la bannière).
        String message = clean(data.get("message"), body);
        String sender = clean(data.get("sender"), "");
        String conversation = clean(data.get("conversation"), title);
        String avatar = data.get("avatar");
        String url = absoluteUrl(data.get("url"));
        boolean group = "group".equals(data.get("chatKind"));
        String replyTo = clean(data.get("replyTo"), "");
        String replyPreview = clean(data.get("replyPreview"), "");

        Bitmap photo = avatar != null ? downloadImage(avatar) : null;

        Person.Builder senderBuilder = new Person.Builder()
                .setName(sender.isEmpty() ? title : sender)
                .setKey(sender.isEmpty() ? conversation : sender);
        if (photo != null) {
            senderBuilder.setIcon(IconCompat.createWithBitmap(circleCrop(photo)));
        }
        Person senderPerson = senderBuilder.build();

        long when = remoteMessage.getSentTime() > 0 ? remoteMessage.getSentTime() : System.currentTimeMillis();
        // Dans le fil, la citation est explicite : « ↪ Bob : … » comme dans une messagerie.
        String entryText = replyTo.isEmpty()
                ? message
                : "\u21AA " + replyTo + " : " + (replyPreview.isEmpty() ? "message" : replyPreview);
        List<ChatEntry> history = chatHistory.get(conversation);
        if (history == null) {
            history = new ArrayList<>();
            chatHistory.put(conversation, history);
        }
        history.add(new ChatEntry(senderPerson, entryText, when));

        NotificationCompat.MessagingStyle style =
                new NotificationCompat.MessagingStyle(isRedactionApp() ? "Wab Rédaction" : "Wab-infos")
                        .setConversationTitle(group ? title : null)
                        .setGroupConversation(group);
        for (ChatEntry entry : history) {
            style.addMessage(entry.text, entry.when, entry.person);
        }

        NotificationCompat.Builder builder =
                new NotificationCompat.Builder(this, WabInfosApp.CHAT_CHANNEL_ID)
                        .setSmallIcon(R.mipmap.ic_launcher)
                        .setColor(Color.parseColor("#0f0f14"))
                        .setStyle(style)
                        .setAutoCancel(true)
                        .setPriority(NotificationCompat.PRIORITY_HIGH)
                        .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                        .setContentIntent(chatIntent(url, conversation))
                        .setDefaults(NotificationCompat.DEFAULT_ALL);
        if (photo != null) {
            builder.setLargeIcon(photo);
        }
        if (group) {
            builder.setSubText(title);
        }

        notifyWithId(conversation, builder.build());
    }

    /** Un identifiant par conversation : les messages d'un même fil s'empilent. */
    private void notifyWithId(String conversation, Notification notification) {
        int id = 0x0C4A7000 ^ conversation.hashCode();
        try {
            NotificationManagerCompat.from(this).notify(id, notification);
        } catch (SecurityException ignored) {
            // Permission POST_NOTIFICATIONS refusée : rien à afficher.
        }
    }

    /* ---------------------------------------------------------------- communs */

    private boolean isRedactionApp() {
        return "com.wabinfos.redaction".equals(getPackageName());
    }

    private String clean(String value, String fallback) {
        return value == null || value.trim().isEmpty() ? fallback : value.trim();
    }

    private String absoluteUrl(String url) {
        String target = url == null || url.isEmpty() ? BuildConfig.SITE_URL : url;
        if (target.startsWith("/") || !target.startsWith("http")) {
            String base = BuildConfig.SITE_URL;
            if (base.endsWith("/")) {
                base = base.substring(0, base.length() - 1);
            }
            return base + (target.startsWith("/") ? target : "/" + target);
        }
        return target;
    }

    private PendingIntent chatIntent(String url, String conversation) {
        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        intent.putExtra("open_url", url);
        intent.putExtra("url", url);
        intent.setData(android.net.Uri.parse(url));
        intent.setAction("wab.open:" + url);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(this, conversation.hashCode(), intent, flags);
    }

    private void showNotification(String title, String body, String url, String imageUrl) {
        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        intent.putExtra("open_url", url);
        intent.putExtra("url", url);
        if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
            intent.setData(android.net.Uri.parse(url));
        }
        intent.setAction("wab.open:" + (url != null ? url : ""));

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        int requestCode = url != null ? url.hashCode() : (int) System.currentTimeMillis();
        PendingIntent pendingIntent = PendingIntent.getActivity(this, requestCode, intent, flags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, WabInfosApp.CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setColor(Color.parseColor("#0f0f14"))
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pendingIntent);

        Bitmap image = imageUrl != null ? downloadImage(imageUrl) : null;
        if (image != null) {
            builder.setLargeIcon(image);
            builder.setStyle(new NotificationCompat.BigPictureStyle()
                    .bigPicture(image)
                    .bigLargeIcon((Bitmap) null)
                    .setSummaryText(body));
        }

        try {
            NotificationManagerCompat.from(this).notify((int) System.currentTimeMillis(), builder.build());
        } catch (SecurityException ignored) {
            // Permission POST_NOTIFICATIONS refusée.
        }
    }

    private Bitmap downloadImage(String urlString) {
        try {
            URL url = new URL(urlString);
            HttpURLConnection connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(5000);
            connection.setDoInput(true);
            connection.connect();
            InputStream input = connection.getInputStream();
            Bitmap bitmap = BitmapFactory.decodeStream(input);
            input.close();
            return bitmap;
        } catch (Exception e) {
            return null;
        }
    }

    /** Photo ronde : la vignette du fil de discussion, comme dans une messagerie. */
    private Bitmap circleCrop(Bitmap source) {
        int size = Math.min(source.getWidth(), source.getHeight());
        if (size <= 0) {
            return source;
        }
        // Cadre la photo sur son carré central, puis découpe ce carré en cercle.
        int left = (source.getWidth() - size) / 2;
        int top = (source.getHeight() - size) / 2;

        Bitmap square = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas squareCanvas = new Canvas(square);
        squareCanvas.drawBitmap(
                source,
                new Rect(left, top, left + size, top + size),
                new Rect(0, 0, size, size),
                new Paint(Paint.FILTER_BITMAP_FLAG | Paint.ANTI_ALIAS_FLAG));

        Bitmap output = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(output);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setShader(new BitmapShader(square, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        float radius = size / 2f;
        canvas.drawCircle(radius, radius, radius, paint);
        return output;
    }
}

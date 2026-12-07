package com.moviewatchlist;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/** Receives instant FCM pushes when google-services.json is configured in android/app/. */
public class MmlFirebaseMessagingService extends FirebaseMessagingService {
    @Override
    public void onNewToken(String token) {
        super.onNewToken(token);
        PushTokenStore.saveToken(getApplicationContext(), token);
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        super.onMessageReceived(message);
        Map<String, String> data = message.getData();
        String title = message.getNotification() != null ? message.getNotification().getTitle() : data.get("title");
        String body = message.getNotification() != null ? message.getNotification().getBody() : data.get("body");
        String route = data.get("route");
        String kind = data.get("kind");
        String channel = ("dm".equals(kind) || "dm_reaction".equals(kind))
            ? PushTokenStore.CHANNEL_MESSAGES
            : ("reply".equals(kind) || "thread_reply".equals(kind))
                ? PushTokenStore.CHANNEL_REPLIES
                : PushTokenStore.CHANNEL_FOLLOWING;
        PushTokenStore.showNotification(getApplicationContext(), channel, title, body, route);
    }
}

# Connect WhatsApp and run the live demonstration

The dashboard's **Setup guide** page shows the same steps and ticks each one it can verify. Allow about an hour the first time. Meta renames its screens now and then, so labels may differ slightly.

You need a deployed app with a public HTTPS address (see [deployment.md](deployment.md)), a Facebook account and your own WhatsApp number. For a quick trial from your own computer, an HTTPS tunnel to port 3000 also works; set `APP_BASE_URL` to the tunnel address and restart.

1. **Create the app.** At [developers.facebook.com/apps](https://developers.facebook.com/apps) choose *Create app*, then the use case for connecting with customers through WhatsApp. Link a business portfolio when asked.
2. **Open WhatsApp, API Setup.** Meta creates a test business account and a free test number.
3. **Note the two IDs** shown there: *Phone number ID* and *WhatsApp Business Account ID*.
4. **Add your phone.** Under *To*, manage the phone number list, add your WhatsApp number and enter the code. Meta's test number can message at most five registered recipients.
5. **Collect the secrets.** The *access token* from API Setup, and the *app secret* from App settings, Basic. The API Setup token expires within about a day. For a longer demonstration, create a system user in Meta Business Settings, assign it the app and the WhatsApp account, and generate a token with `whatsapp_business_messaging` and `whatsapp_business_management`.
6. **Enter them in the dashboard**, under Integrations, with a verify token you make up (any long random phrase). Add your number, with country code, to *Allowed numbers*, and keep the allowlist on. Everyone else is ignored and their messages are not stored.
7. **Press Check connection.** The status becomes *Connected* only when Meta accepts the credentials.
8. **Verify the webhook.** In Meta, WhatsApp, Configuration, edit the webhook. Callback URL: `https://your-app/api/webhooks/whatsapp`. Verify token: the same phrase.
9. **Subscribe to the `messages` field** on the same screen.
10. **Send a test message** from Integrations (the `hello_world` template), then reply *Hi* from your phone.

## Demonstration script

On your phone, as a made-up patient:

1. *What are your consultation fees?*
2. *I need a dental appointment tomorrow*. Pick a time, type a made-up name, then tap **Confirm**.
3. Show **Appointments** on the dashboard; the booking appears without a refresh.
4. *ನಾಳೆ ಚರ್ಮ ವೈದ್ಯರ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬೇಕು*, to show Kannada.
5. *Reschedule my appointment*, then *Cancel my appointment*.
6. *I want to talk to a person*. In the **Inbox**, reply as staff, then choose **Resume assistant**.

For double-booking protection, use the **Simulator** with patients A and B on the same time.

## Templates

WhatsApp allows ordinary messages only within 24 hours of the patient's last message. Later reminders need approved templates. In Integrations, choose **Submit missing templates to Meta**, wait for approval, then **Refresh status**. Until then, reminders outside the window are recorded as failed with the reason; they are never silently dropped.

## If something does not work

| What you see | Try |
|---|---|
| Webhook verification fails | The verify token differs, or `APP_BASE_URL` is not the public address. Open `/api/health`: it should say `{"ok":true}` |
| Verified, but no messages arrive | Subscribe to `messages`. If Meta's own test event arrives but real messages do not, publish the app (switch it to Live) and subscribe the business account with the command below |
| Messages arrive but get no reply | Your number is missing from *Allowed numbers*, or automatic replies are off in AI settings, or the chat is taken over |
| `401` in Meta's webhook log | The app secret is wrong or belongs to another app |
| Error 190 | The access token expired. Create a system user token |
| Error 131030 | The recipient is not on Meta's test number list |
| Error 131047 | Outside the 24-hour window. Use a template |

Subscribe the business account to your app (fill in both values):

```bash
curl -X POST "https://graph.facebook.com/v26.0/YOUR_BUSINESS_ACCOUNT_ID/subscribed_apps" -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

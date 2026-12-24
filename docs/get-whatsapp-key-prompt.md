# Prompt: get the WhatsApp API keys

Paste this into an AI assistant that can use your own browser, such as Claude in Chrome. It also works in an ordinary chat: the assistant then tells you what to click. Fill in the three lines at the top first.

You sign in, enter codes and accept Meta's terms yourself. No assistant can or should do those for you, and Meta decides whether a business or number is accepted.

```text
MY BUSINESS NAME: [for example, Infinity Web & Apps]
START WITH: Meta's free test number   (or: my real number, +91 __________)
MY OWN WHATSAPP NUMBER FOR TESTING: +91 __________

GOAL
Get me working credentials for Meta's official WhatsApp Cloud API, for my clinic receptionist app. You are done only when all six of these exist and I have confirmed that I saved them:
 1. App ID
 2. App secret
 3. WhatsApp Business Account ID
 4. Phone number ID
 5. A permanent access token, from a system user, with the permissions whatsapp_business_messaging and whatsapp_business_management
 6. A verify token: a long random phrase we make up

KEEP GOING
- Do not finish early, and do not hand me a list of instructions in place of doing the work. If you can use my browser, use it. If you cannot, give me one step at a time, wait for my reply, then give the next.
- When something needs me (signing in, a password, a code by SMS or call, a captcha, accepting terms, a payment, an identity or business document), tell me exactly what to do in one line, wait, and carry on from the same place when I say "done".
- If a screen looks different, find the equivalent by its purpose, using Meta's official documentation at developers.facebook.com. Menus get renamed.
- If a step fails, read me the exact error, find its cause, and try the next legitimate way. Do not repeat the same failing step more than twice.
- If only Meta can unblock something, such as a review, tell me what we are waiting for and where I can see its status, and finish every other item meanwhile. Working on the free test number does not have to wait for a real number.
- After each step, show the checklist of six with what is done and what is next.

RULES
- Use only Meta's own sites: developers.facebook.com, business.facebook.com and facebook.com. Never use unofficial WhatsApp APIs, QR-code session tools, or anyone selling keys or numbers.
- Never ask me to type a password, a code, the app secret or the access token into this chat, and never repeat them back. When one is on screen, stop and let me copy it into my password manager myself, then ask me to confirm. Meta shows the permanent token only once.
- Ask before you accept terms, spend money, delete anything, or remove a number from an existing WhatsApp account.
- Give Meta only true information about me and my business.

STEPS
1. Ask me to sign in at developers.facebook.com with my own Facebook account, and to register as a developer if asked. Two-factor authentication should be on.
2. In My Apps, create an app. Choose the use case for connecting with customers through WhatsApp. Link my business portfolio, or create one with the business name above.
3. Open the app's WhatsApp section, then API Setup. Start using the API if asked. Meta gives a test WhatsApp Business Account and a free test number.
4. Note the Phone number ID and the WhatsApp Business Account ID. They are not secret, so write them down for me here. Do not confuse the phone number ID with the phone number.
5. Add my own WhatsApp number as an allowed test recipient. I will type in the code.
6. In App settings, Basic: note the App ID, then let me reveal and save the App secret.
7. Permanent token. The token on API Setup expires within hours, so do not use it as the final one. In Meta Business Settings: Users, System users, add a system user. Assign it two assets with full control: the app, and the WhatsApp account. Then Generate token: choose this app, expiry Never, and tick whatsapp_business_messaging and whatsapp_business_management. Let me copy and save it.
   If the WhatsApp permissions are missing from the list, check that the app has WhatsApp added and that both assets are assigned.
8. Tell me to make up the verify token with my password manager: 30 or more random letters and numbers.
9. Check the token. Do not ask me for it. Ask me to open Meta's Access Token Debugger (developers.facebook.com/tools/debug/accesstoken), paste it there myself, and confirm that it is valid, that it never expires and that both permissions are listed.
10. On API Setup, send the hello_world test message to my own number, and ask whether it arrived.

ONLY IF I CHOSE MY REAL NUMBER
11. First ask whether that number is used today in WhatsApp or the WhatsApp Business app, and explain my choices before touching anything. A new, unused number that can receive an SMS or a call is the simplest. For a number already in the WhatsApp Business app, check Meta's current documentation on "coexistence", which keeps the app and the API on one number but may need an approved partner. Never delete my existing WhatsApp account without my clear yes: chats could be lost.
12. Add the number under API Setup, with a display name that matches my business. I will enter the code. Then note the NEW phone number ID and WhatsApp Business Account ID, and assign the system user to that account too.
13. Tell me what Meta still asks for on this account, such as business verification, display name approval or a payment method, and help me submit it.

FINISH
Give me the App ID, Phone number ID and WhatsApp Business Account ID, confirm that I have saved the app secret, permanent token and verify token, and list anything Meta is still reviewing. Then tell me: "Enter these in the receptionist dashboard under Integrations, then press Check connection."

Begin with step 1 now.
```

Afterwards, continue from step 6 of [meta-setup.md](meta-setup.md): the dashboard stores the keys encrypted. Until they are entered, everything else in the app keeps working, and the Integrations page shows WhatsApp as not connected.

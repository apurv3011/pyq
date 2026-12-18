# QuestionHour for Android (Play Store)

This folder is the Android app. It is a **Trusted Web Activity**: a small app that opens
https://pyq-flax.vercel.app full screen in Chrome, with no address bar. So:

- Everything on the website works in the app, including Google sign-in and sharing.
- **Website updates reach the app straight away.** You only upload a new app to the Play Store
  when something in this `android/` folder changes (icon, name, colours).

You do not need Android Studio: GitHub builds the app for you (step 3).

---

## 1. Play Console account

1. Sign up at https://play.google.com/console (one-time US$25). A **personal** account is fine.
2. **Create app** → name *QuestionHour*, default language English (India) or English (US), *App*, *Free*.

> **New personal accounts must run a closed test first:** at least **12 testers** opted in for
> **14 days in a row**, before Google lets you publish to everyone. Start this early (step 5).

## 2. Make your upload key (once)

The upload key proves future updates come from you. Make it on your own computer and
**never commit it**. If you have Android Studio, `keytool` is in its `jbr\bin` folder; any Java 17+ works too.

```
keytool -genkeypair -v -keystore questionhour-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
```

It asks for a password (remember it) and your name. Keep `questionhour-upload.jks` and the
password somewhere safe, such as a password manager. (If you lose it, Play support can reset the upload key.)

Then add four **repository secrets** in GitHub → the `pyq` repo → Settings → Secrets and variables → Actions → *New repository secret*:

| Name | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the key file as text: on Windows PowerShell run `[Convert]::ToBase64String([IO.File]::ReadAllBytes("questionhour-upload.jks")) \| Set-Clipboard` and paste; on Mac/Linux `base64 -i questionhour-upload.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | the password |
| `ANDROID_KEY_ALIAS` | `upload` |
| `ANDROID_KEY_PASSWORD` | the password again |

## 3. Build the app

GitHub → *Actions* → **Android app** → *Run workflow*. Enter:

- **Version code**: `1` the first time, then 1 higher for every upload (2, 3, ...).
- **Version name**: what people see, e.g. `1.0.0`.

When it finishes (about 3 minutes), download the artifact at the bottom of the run page. It has:

- `app-release.aab`: upload this to the Play Store.
- `app-release.apk`: install this on your own phone to try it.

## 4. Upload and link the app to the website

1. Play Console → *Test and release* → *Testing* → **Closed testing** → create a track → *Create new release*
   → upload `app-release.aab`. Keep **Play App Signing** on (the default).
2. Play Console → *Test and release* → *App integrity* → *App signing*. Copy both **SHA-256** fingerprints:
   the *App signing key certificate* and the *Upload key certificate*.
3. Vercel → the `pyq` project → Settings → Environment Variables → add
   `ANDROID_CERT_SHA256` = both fingerprints separated by a comma
   (`AB:CD:...:12, 34:56:...:EF`) → Save → redeploy.
4. Open https://pyq-flax.vercel.app/.well-known/assetlinks.json: it should list
   `com.questionhour.app` and the two fingerprints.

Without step 3 the app still works, but Chrome shows its address bar at the top.

## 5. Store listing, policies and testers

- **Store listing:** text and images are in [`store/`](store/listing.md) (icon, feature graphic, screenshots).
- **App content:** answers for privacy policy, ads, data safety, content rating and account
  deletion are in [`store/listing.md`](store/listing.md). The privacy policy is at `/privacy`
  and the account-deletion page at `/delete-account`.
- **Reviewer login:** make a test account for Google's reviewers and enter it under *App access*.
- **Testers:** add 12+ people's Gmail addresses to the closed test (or a Google Group), send them
  the opt-in link, and ask them to keep the app installed for 14 days. Then apply for production.

## Later updates

- Website changes: nothing to do here.
- App changes (this folder): run the workflow again with a **higher version code**, then upload
  the new `.aab` to a release in Play Console.

## Building on your own computer (optional)

With Android Studio, open this `android/` folder and use *Build → Generate Signed App Bundle*.
From a terminal: `./gradlew bundleRelease` (`gradlew.bat bundleRelease` on Windows), with the
environment variables `KEYSTORE_FILE`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` and `KEY_PASSWORD` set to sign it.

## Settings

- `gradle.properties`: `siteHost` (the website the app opens), `versionCode`, `versionName`.
- `app/src/main/res/values/colors.xml`: status bar and splash colours.
- Package name: `com.questionhour.app`. It can never change once the app is on the Play Store.

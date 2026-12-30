# FitnessBridge mobile

FitnessBridge is an iPhone app for one person's food, workouts, sleep and recovery, with an AI coach that answers from your own data. It is built with Expo and needs the [FitnessBridge server](https://github.com/Naveen-Data/FitnessBridge).

| Tab | What it does |
| --- | --- |
| **Today** | The day's calories, activity and recovery at a glance. |
| **Recovery** | Sleep, HRV, resting heart rate, stress and training load. |
| **Nutrition** | [Log food](#log-food) by search, barcode, label photo or voice, and see trends. |
| **Training** | [Workout mode](#workout-mode) with live heart rate, history, progress and records. |
| **Coach** | [Ask questions](#coach), get reports, or log by speaking or with a photo. |
| **Settings** | Goals, appearance, server, Zepp and Apple Health. |

The browser version covers dashboards and typed logging. Barcode scanning, photos, workout mode and Apple Health need a signed build on an iPhone.

## Install the app dependencies

Install Git, npm and a compatible Node.js release. React Native supports Node 22.13 or later in the 22 series, 24.3 or later in the 24 series, or 26 and newer.

```sh
git clone https://github.com/Naveen-Data/FitnessBridge_mobile.git
cd FitnessBridge_mobile
npm ci
```

Use the repository root for all app commands. The local native module lives in [modules/fitness-health](modules/fitness-health). Expo generates the iOS project during setup.

## Start the backend

If you already have a FitnessBridge server, get its URL and API token from the server owner and skip to [Run in a browser](#run-in-a-browser) or [Install on an iPhone](#install-on-an-iphone).

For a local server, install Docker with Compose and start Docker. In another terminal, clone the [backend repository](https://github.com/Naveen-Data/FitnessBridge) into a separate directory. Run these commands once for a fresh checkout on macOS or Linux.

```sh
git clone https://github.com/Naveen-Data/FitnessBridge.git
cd FitnessBridge
umask 077
test -e .env || printf 'POSTGRES_PASSWORD=%s\nAPI_TOKEN=%s\n' \
  "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" > .env
```

Start the server from the backend repository root. Choose one command and leave it running.

- For a browser on the same computer, run `docker compose up --build`.
- For an iPhone on trusted Wi-Fi, run `API_BIND=0.0.0.0 docker compose up --build`. This exposes the API on all network interfaces. Use HTTPS for remote access.

Compose starts PostgreSQL, applies the schema and serves the API on port 8000. Check the server from another terminal.

```sh
curl -fsS http://127.0.0.1:8000/health
```

Expect `{"status":"ok"}`. Keep the backend `.env` private and reuse it on subsequent starts. The API token grants access to your records. On macOS, copy it from the backend repository root with this command.

```sh
sed -n 's/^API_TOKEN=//p' .env | tr -d '\n' | pbcopy
```

Clear the clipboard after pasting with `pbcopy < /dev/null`. To stop the backend, press Control-C and run `docker compose down`. The database persists in a Docker volume.

## Run in a browser

From the mobile repository root, start Expo on the port allowed by the backend's default browser configuration.

```sh
npm run web -- --port 8081
```

Open [localhost:8081](http://localhost:8081) and follow [Connect to the server](#connect-to-the-server). The browser stores credentials for the current tab session.

## Install on an iPhone

Use a Mac with Xcode, iOS platform support and CocoaPods, plus an iPhone running iOS 17 or later. Open Xcode once to complete installation.

1. Sign in under **Xcode → Settings → Accounts**. Connect the unlocked iPhone by USB, accept the trust prompts and let Xcode pair it.
2. Enable **Settings → Privacy & Security → Developer Mode** on the phone. Restart and confirm when prompted. [Apple Developer Mode guide](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)
3. Generate the native project and open the Xcode workspace from the mobile repository root. [Expo Prebuild guide](https://docs.expo.dev/workflow/prebuild/)

   ```sh
   npx expo prebuild --platform ios
   open ios/*.xcworkspace
   ```

4. Select the **FitnessBridge** app target in Xcode. Under **Signing & Capabilities**, enable automatic signing and select your team. Check that the signing profile supports HealthKit and Background Delivery. If the bundle identifier is unavailable, give `ios.bundleIdentifier` a unique value in [app.config.js](app.config.js) and repeat step 3.
5. Build and install the development client. Choose your iPhone when prompted.

   ```sh
   npx expo run:ios --device
   ```

6. Keep the phone and Mac on the same Wi-Fi. Accept the local network prompt and open the installed FitnessBridge app. For later JavaScript sessions, start Metro with `npx expo start --dev-client` and open the app. Rebuild after changing Swift code, native dependencies, entitlements or native configuration.

### Install through SideStore

SideStore can keep the app signed without a Mac. Build the app as an IPA, open it in SideStore on the iPhone, and refresh it there. A free Apple account signs apps for 7 days, so refresh before that runs out. A daily Shortcuts automation can turn on SideStore's tunnel, refresh the apps and turn the tunnel off.

### Manual logging without HealthKit

If your signing profile cannot enable HealthKit, use this build for manual logging. Save any native edits first because `--clean` regenerates the iOS project.

```sh
HEALTHKIT_DISABLED=1 npx expo prebuild --platform ios --clean
HEALTHKIT_DISABLED=1 npx expo run:ios --device
```

To restore HealthKit, repeat these commands without `HEALTHKIT_DISABLED=1` and check signing again.

## Connect to the server

1. Choose the server origin for your device. For a local browser use `http://127.0.0.1:8000`. On an iPhone, use the Mac's Wi-Fi IPv4 address, such as `http://192.168.1.25:8000`. Find it in Wi-Fi settings or run `ipconfig getifaddr en0` on the Mac. For a hosted server use its HTTPS origin.
2. Open the origin with `/health` appended in the device browser and check for the success response.
3. In FitnessBridge, open **Settings → Server**. Enter the origin alone in **Server URL**, paste the **API token** and tap **Save and connect**. Use **Edit connection** to change servers. The iPhone keeps them in its Keychain and leaves them out of phone backups, so enter them again on a new phone.
4. Fill in **Body & goals** in Settings and log your weight under **Nutrition → Trends**. The server then works out daily calories, protein, carbs and fat. Each workout adds what it burned to that day, with strength sessions capped because bands read lifting high.

## Log food

In **Nutrition → Log**, choose the meal and add foods:

- **Search** your own foods, Indian dishes, Open Food Facts and USDA.
- **Scan a packet** finds a product by its barcode. If nobody has added it, photograph the label (up to 3 photos) and the app fills in the values per 100 g and per serving. Check them before saving.
- **Say what you ate**, such as "two rotis and a bowl of dal". Check the foods and amounts before saving.
- **Save only, don't log** adds a food to your list without adding it to a meal.

Reading labels and spoken meals needs AI on the server. The rest works without it. Speech is turned into text on the iPhone, or by Apple's servers if the phone can't do it.

## Coach

Type a question under **Coach**, or tap **Daily report** or **Weekly review**. With AI on, the coach looks up your data and answers in plain words. Without it, you get the app's own review of the numbers.

You can also speak or send photos here to log a meal or a workout. The app shows what it understood, and nothing is saved until you confirm.

Chats are saved on your server. **Earlier chats** at the bottom of the tab opens one again, so you can read it or carry on, or deletes it.

**AI used today** shows how much of the server's daily limit is gone and when it resets. The [server readme](https://github.com/Naveen-Data/FitnessBridge#ai-and-privacy) lists what is sent to the AI provider.

## Workout mode

In **Training → Log**, choose the activity and tap **Start workout**. Tap **Change** to set the heart-rate limits, which are remembered per activity (default 160 and 110 bpm). The strap connects by itself and keeps reconnecting after any failure.

**Strength:** you start and stop every set. Heart rate only reminds you to rest or that you are ready.

- **In the app:** tap **Start set**, then **Set done** on that set. **Set done** saves its work time and the rest after it.
- **Action button:** in iPhone **Settings → Action Button → Shortcut**, choose FitnessBridge's **Start or stop set**. Sets timed this way wait in order: tap **Set done** once per set when you fill them in.
- **Lock Screen and Dynamic Island:** the clock, set number, heart rate and a **Start set** or **Stop set** button show there. In the Dynamic Island, press and hold to see the button. On a locked iPhone, iOS asks for Face ID first.
- **Notification:** heart-rate reminders have the same button: press and hold them. If Live Activities are off in iPhone Settings, one quiet notification keeps the button.
- **Siri:** say "Hey Siri, start set in FitnessBridge" or "stop set in FitnessBridge".

**Other activities:** work and rest switch by themselves.

- **Break:** tap **Start break**, say "Hey Siri, start break in FitnessBridge", or let heart rate stay at or above the upper limit for 10 seconds.
- **Resume:** after at least 30 seconds of rest, and 3 seconds at or below the lower limit, you get "Back to your workout", spoken if headphones are connected.

- **Finish:** tap **End workout**, then **Save workout**. The saved start time and length let the server merge it with the Zepp copy.

The checks run natively, so they continue with the screen locked. The running workout is also saved on the iPhone every few seconds: if the app closes in the middle, open it again within 4 hours and it carries on.

**Siri:** after an activity has been started once from the app, say "Hey Siri, start running workout in FitnessBridge" (also strength, cycling, swimming, boxing, HYROX or MMA). Siri uses that activity's last limits, or asks you to set them up.

**Workout review:** open a strength workout under **History**; a new one opens after saving. The review compares it with last time, points out falling reps and big weight jumps, counts the week's sets per muscle, and says what weight and reps to use next. With AI on, the coach adds a short comment. You can also ask the coach "How was my workout?" Enter the total for two dumbbells, not one.

**Route:** with GPS on (the default for running and cycling; **Change** switches it) the iPhone records the track, distance, pace, speed and elevation gain, so carry the phone. Ending a workout fills these in, along with duration and average and maximum heart rate. Under **History**, **Show route map** draws it on Apple Maps; **Share** opens the share sheet, for Instagram Stories and other apps. The full track is shared, including where you started.

**Logging sets:** each exercise shows what you did last time. **More options** has set types, presets, separate left and right reps, and **Body weight only**.

**Without workout mode:** tap **Log a finished workout** to type one in, or describe or photograph it under **What did you do?** (needs AI). If the strap recorded a workout by itself, open it under **History** and tap **Classify and edit**.

**Copies:** the server combines records of one session when their times overlap. If two copies remain, use **History → Merge copies of one session**.

**Training extras:** spoken distance and time each kilometre; auto-pause (standing still is not counted); splits with pace, heart rate and climb; runs matched by route; an effort score from heart-rate zones (set your max HR); weekly targets, streak, calendar, personal records and a route heatmap under **Progress**.

## Sync Zepp, Apple Health and the Helio Strap

The server fetches from Zepp every 10 minutes once deployed. Zepp only has new readings after the Zepp app has synced with the strap. Until last night's sleep arrives, **Today** says so in the morning and has an **Open Zepp** button. Coming back to FitnessBridge syncs again.

**When the Zepp token expires**, the app shows a notice. Paste a new token under **Settings → Zepp**, which also says where to find it, and tap **Check and save**. The server needs no restart.

Apple Health is the backup for Zepp. While the server reports Zepp as working, the app uploads only weight. When Zepp fails, the app turns automatic sync on and uploads the other metrics from the day of the failure.

So that the backup has data, enable Apple Health sharing in Zepp and check that a sample appears in Apple's Health app. In FitnessBridge, select **Settings → Apple Health → Request access** and choose the metrics to share. Check the server address first, because the app uploads health data to it.

Reopen the app and check the last sync time. Compare a day in **Today** or **Recovery** with your source data. A second sync should preserve the totals for unchanged readings.

For live heart rate, wake the strap, enable Bluetooth on the iPhone and tap **Start workout** under **Training → Log**, allowing Bluetooth and notifications when asked. There is no connect button. The strap must advertise, or already share with the iPhone, the standard Bluetooth Heart Rate service under a name containing Helio. iOS controls background delivery.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Development build cannot reach Metro | Start `npx expo start --dev-client` in this repository. Check Wi-Fi, local network permission and the Mac firewall. Scan the new QR code if the Mac's address changed. |
| Server unreachable on iPhone | Check `/health` in Safari. Use the Mac's private IP and confirm the API is bound to the LAN. Guest networks may isolate devices. |
| Authentication fails | Recopy the token for the selected server. If you changed the backend environment, recreate the API container. |
| Browser cannot load data | Use port 8081 and check the backend's allowed browser origins. |
| Apple Health requires a development build | Install the signed iOS build with HealthKit enabled. Restarting Metro alone cannot install native modules. |
| Missing Health readings | Check permissions in Health for FitnessBridge and Zepp. Empty results can reflect restricted read access or missing samples. |
| Strap unavailable | Wake it, check Bluetooth permission and bring it near the phone. Workout mode keeps retrying. |
| Signing expires | Refresh the app in SideStore, or build and install it again from Xcode. |
| Zepp notice stays | Paste a new token under **Settings → Zepp**. |
| "AI is off on your server" | Set `COACH_KEY` on the server. |
| AI limit reached | It resets at midnight UTC. Logging by hand still works. |

## Development checks

Run these from the mobile repository root after installing dependencies.

```sh
npx tsc --noEmit
node scripts/metrics_check.mjs
npm run lint
npm audit
```

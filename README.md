# FitnessBridge mobile

FitnessBridge is an Expo app for recording meals, weight and workouts, reviewing daily metrics and recovery, and asking the coach questions. The browser supports manual logging and dashboards. Apple Health and live Helio Strap heart rate require a signed development build on a physical iPhone.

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
3. In FitnessBridge, open **Settings → Private backend**. Enter the origin alone in **Server URL**, paste the **API token** and tap **Save and connect**. Use **Edit connection** to change servers. The iPhone stores credentials in SecureStore.
4. Log a meal or workout, refresh and confirm the entry appears for the selected date.

## Workout mode

In **Training → Log a session**, choose the activity and tap **Start workout**. The heart-rate limits are remembered per activity (default 160 and 110 bpm). The strap connects by itself and keeps reconnecting after any failure.

- **Break:** tap **Set done** on a set, tap **Start break**, say "Hey Siri, start break in FitnessBridge", or let heart rate stay at or above the upper limit for 10 seconds.
- **Resume:** after at least 30 seconds of rest, and 3 seconds at or below the lower limit, you get "Back to your workout", spoken if headphones are connected.
- **Sets:** **Set done** records that set's work time and the rest after it. Work time starts at the resume alert, so it includes setting up.
- **Finish:** tap **End workout**, then **Save workout**. The saved start time and length let the server merge it with the Zepp copy.

The checks run natively, so they continue with the screen locked.

**Siri:** after an activity has been started once from the app, say "Hey Siri, start running workout in FitnessBridge" (also strength, cycling, swimming, boxing, HYROX or MMA). Siri uses that activity's last limits, or asks you to set them up.

**Route:** with **Route (GPS): on** (the default for running and cycling) the iPhone records the track, distance, pace, speed and elevation gain, so carry the phone. Ending a workout fills these in, along with duration and average and maximum heart rate. In session history, **Show route map** draws it on Apple Maps; **Share** opens the share sheet, for Instagram Stories and other apps. The full track is shared, including where you started.

**Training extras:** spoken distance and time each kilometre; auto-pause (standing still is not counted); splits with pace, heart rate and climb; runs matched by route; an effort score from heart-rate zones (set your max HR); weekly targets, streak, calendar, personal records and a route heatmap under **Progress**.

## Sync Apple Health and Helio Strap

Apple Health is the backup for Zepp. While the server reports Zepp as working, the app uploads only blood oxygen and weight. When Zepp fails, the app turns automatic sync on and uploads the other metrics from the day of the failure.

For Zepp readings, enable Apple Health sharing in Zepp and check that a sample appears in Apple's Health app. In FitnessBridge, select **Settings → Apple Health → Request access** and choose the metrics to share. Verify the server first. The initial sync can upload the full readable history of those metrics from all Apple Health sources.

Reopen the app and check the last sync time. Compare a day in **Today** or **Recovery** with your source data. A second sync should preserve the totals for unchanged readings. The app also requests Zepp recovery data from the server. Direct Zepp sync requires `ZEPP_TOKEN` and `ZEPP_USER_ID` in the backend environment. Keep those credentials on the server.

For live heart rate, wake the strap, enable Bluetooth on the iPhone and start a workout under **Training → Workout mode**, allowing Bluetooth and notifications when asked. There is no connect button. The strap must advertise, or already share with the iPhone, the standard Bluetooth Heart Rate service under a name containing Helio. iOS controls background delivery.

### Optional direct Zepp sync with local Docker

For the local Compose setup, add `ZEPP_TOKEN` and `ZEPP_USER_ID` to the backend's private `.env`. Create `compose.override.yaml` beside `compose.yaml` in the backend repository to pass those values to the API container.

```yaml
services:
  api:
    environment:
      ZEPP_TOKEN: ${ZEPP_TOKEN}
      ZEPP_USER_ID: ${ZEPP_USER_ID}
```

Restart with the same Compose command you used earlier and reopen the app. The Oracle Cloud Compose configuration already passes these variables through.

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
| Signing expires | Refresh the signing profile in Xcode and reinstall the build. |

## Development checks

Run these from the mobile repository root after installing dependencies.

```sh
npm run lint
npx tsc --noEmit
```

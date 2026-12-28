# Preview a theme on Android

Run Studio beside the launcher's Java renderer on your computer. This optional source-checkout feature works without a car, an OEM framework APK, a NEMESIS installer or a publisher key. The regular Studio app runs without the Android SDK.

## First run

1. Install Node.js 22.14 or newer and JDK 17 or newer. Put the JDK tools on your PATH or set `JAVA_HOME`.
2. In Android Studio's [SDK Manager](https://developer.android.com/studio/intro/update#sdk-manager), install Android SDK Platform 35, Build Tools 35.0.0, Platform Tools and Android Emulator. Set `ANDROID_HOME` to the SDK directory. The script also accepts `ANDROID_SDK_ROOT` or a project-local SDK at `.build-tools/android-sdk`. Compilation requires Platform 28 or newer.
3. In [Device Manager](https://developer.android.com/studio/run/managing-avds), create a virtual device named **Gen5W** with a stock Android 9 (API 28) or newer image for your CPU. For a close match, use a landscape 1920 × 720 display at 160 dpi. A regular phone or tablet emulator also works. The preview fits the whole dashboard without stretching it.
4. Quit Studio. From the repository root, run

   ```sh
   npm ci
   npm run preview:android
   ```

The command builds the debug APK, installs it on the emulator, and opens Studio. Open a theme folder or choose **Start with template**. Look for **Android preview** above the canvas.

Drag a layer, change a page, or adjust **Sensors**. The emulator shows your changes, including unsaved edits and undo. Studio uses your usual project folders and saves changes there automatically.

Quit Studio to stop the preview activity. You can keep the emulator open between sessions. Run `npm start` for regular editing.

## Choosing an emulator

With no running emulator, the command starts the virtual device named `Gen5W`. If you have a differently named device, start it in Device Manager first. A single running emulator is selected automatically. To choose between multiple emulators, use the serial from `adb devices` or set `ANDROID_SERIAL`.

```sh
npm run preview:android -- emulator-5554
```

The command rejects physical devices. If you closed the preview with Android's Back button, reopen it on the same emulator while Studio is running.

```sh
adb -s emulator-5554 shell am start -n com.gen5w.preview/.PreviewActivity
```

## What the preview shows

The separate debug app uses the launcher's `LayoutEngine`, `BackgroundHostView` and `AssetResolver`. It draws at 1920 × 720, reserving 90 pixels for a placeholder when the theme enables the system bar. Studio supplies simulated data. Page navigation works locally. Vehicle commands, other app launches, live album art, service overlays and the actual OEM system bar are outside this preview. Fonts and graphics can differ between a modern Android image and a KitKat head unit.

Sync is one-way. Studio sends the active layout, page selections and readings via ADB to the app's private storage. Switching packs or importing assets also sends a theme ZIP. The preview app needs no network permission. Its last copy remains on the virtual device. To remove the app and its copy, run `adb -s emulator-5554 uninstall com.gen5w.preview`. This also resolves a signing mismatch if another checkout installed the app with a different preview key.

The command builds `build/preview/Gen5WPreview.apk` with a locally generated debug key under `keys/development/`. The car APK and release ZIPs do not include this activity.

## Verify the live connection

Run the smoke test with the same Android SDK and virtual device. Keep the preview activity in the foreground on the emulator.

```sh
npm run test:preview
```

To select a running emulator, use `npm run test:preview -- emulator-5554`. The test opens Studio with a temporary profile and imports a disposable theme. It compares pixels on the Studio canvas and in emulator screenshots after import, a background color edit, and undo.

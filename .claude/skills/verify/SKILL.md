---
name: verify
description: Launch and drive the FreshPlate Expo app in Expo Go on the iOS simulator or an Android emulator, with the local FastAPI backend, to prove a change works the way a user sees it. Use before calling any mobile or API change done, to close a ticket, or whenever a playbook asks to verify in the real app.
---

# Verify FreshPlate in the real app

FreshPlate is an Expo (SDK 58) app that runs in **Expo Go** on an iOS simulator (the default) or an Android emulator, talks to Supabase directly for inventory, and calls the local FastAPI server for AI features and cooking. A proof means driving that real app, screen by screen, and checking the stored rows that changed.

All helpers live in `.claude/skills/verify/scripts/` and run from the repo root. Settings (ports, paths) are in `scripts/env.sh`; each platform's device settings are in `scripts/platform/ios.sh` and `scripts/platform/android.sh`.

## Ground rules

- **One run at a time, across every session, worktree and platform.** There is one signed-in simulator, one signed-in emulator, one Supabase project and one household, and both platforms share the API and Metro. An iOS run and an Android run take the same lock. `launch.sh` takes a lock in the shared git directory and exits with code 3 if another checkout holds it, naming the holder and when it started. When that happens, keep coding, then retry `launch.sh` every few minutes. Never stop another checkout's servers or delete its lock. `cleanup.sh` releases the lock, so always run it when your proof is done, including after a failed attempt. A lock left behind by a crashed run is taken over automatically after 5 minutes once the holder's servers have stopped. A launch that fails releases its own lock. `scripts/test-lock.sh` tests these rules, and `scripts/test-device.sh` tests that launch and cleanup touch only what their own run started, both against stand-in `xcrun` and `adb` without touching the simulator, the emulator or the real lock.
- **Servers you didn't start.** If `doctor.sh` shows servers you didn't start from this checkout, they belong to Brandon: reuse them, never kill them.
- **Real data.** Supabase is the hosted project, not a local copy. Every add, delete, save and cook changes Brandon's real household. Name test items `verify-<something>` and remove them at the end of the run. Never swipe, edit or delete a real item, even to take a screenshot: on `main` a full swipe on an Inventory row deletes it with no Undo. Add a `verify-` item first and act on that.
- **No sign-in by agents.** Sign-in is Google or Apple only. If the app shows the login screen, stop and ask Brandon to sign in on the simulator or emulator. Never type credentials, and never tap through a sign-in page.
- **AI calls cost money.** Recipe generation calls Gemini (paid tier) and recipe photos call a paid image API. Generate only when the feature under test needs it, and once per run, not in a loop.

## Launch

```bash
.claude/skills/verify/scripts/launch.sh <run-name>
```

It boots the pinned simulator (`iPhone 17 Pro Max`, iOS 26.3, `60ACCFBE-…`), starts or reuses the API on `:8000` and Metro on `:8081`, cold-opens `exp://127.0.0.1:8081` in Expo Go, waits for Metro to log `iOS Bundled`, and saves `00-launch.png`. It prints the run directory.

**Right after launch, attach the simulator panel** so Brandon can watch the run inside the Claude app: call the iOS Simulator tool with `action: "attach"` and `device: "60ACCFBE-1E1D-4C9B-A88E-497999D8DB5F"`. If it errors because the input connection is still starting, wait about 10 seconds and retry. The standalone Simulator app stays closed unless `VERIFY_SIMULATOR_APP=1` is set for the cliclick fallback.

**Ready** means `00-launch.png` shows the Home screen ("Good afternoon/morning, …", the "What do you want to cook?" card, and the bottom tab bar) with the counts and fridge list loaded. Gray placeholder bars that never fill in, or a "Network request failed" toast, mean not ready: run the doctor.

A server already on a port is reused only if it runs from this repo. If an earlier verify run started it, `launch.sh` prints where its log is (in that earlier run's directory). If Brandon started it, its logs are in his terminal and the run has no `api.log` or `metro.log`.

### Android

```bash
.claude/skills/verify/scripts/launch.sh <run-name> --platform android
```

`VERIFY_PLATFORM=android` works too. Later helpers read the platform from the active run, so `shot.sh`, `record.sh`, `route.sh`, `doctor.sh` and `cleanup.sh` need no flag. `launch.sh` refuses to switch platforms while this checkout still has an active run of the other one; run `cleanup.sh` first.

It boots FreshPlate's own AVD, `FreshPlate_API_33` (Pixel 6, Android 13, Google APIs image, 4 GB of RAM), as `emulator-5584`, creating the AVD on first use. With less RAM, Expo Go stops responding under memory pressure. It never boots another AVD: the others on this Mac belong to other projects. The emulator window opens so Brandon can watch; set `VERIFY_EMULATOR_HEADLESS=1` to hide it. Then it:

- installs Expo Go 58.0.7 from `~/.expo/android-apk-cache/Expo-Go-58.0.7.apk` if the AVD doesn't have it, after checking the file's SHA-256. If the APK is missing, launch stops and names the download. Ask before fetching it. If the AVD has another Expo Go version, launch stops instead of replacing it, because uninstalling Expo Go deletes the signed-in session.
- runs `adb reverse` for the Metro and API ports, so `exp://127.0.0.1:<metro port>` and a localhost API URL reach this Mac. App code and `mobile/.env` stay as they are.
- marks Expo Go's first-run tour as seen before each cold open. Otherwise its dev-menu backdrop covers the app and swallows every tap.
- starts or reuses the servers, cold-opens the project in Expo Go, waits for Metro to log `Android Bundled`, and saves `00-launch.png`. On a cold boot that shot can still show the splash screen, so take `shot.sh` a few seconds later before judging it.

**First launch: sign-in.** A new AVD has no session, so the app opens on the login screen. Stop there and ask the hub (or Brandon) to have Brandon sign in to the **demo account** on the emulator window once. Don't tap "Continue with Google" yourself. Google returns to `exp://127.0.0.1:<metro port>/--/auth/callback`, and Supabase only allows the ports on its redirect list (8081 and 8091), so use one of those. The session lives on the AVD's data partition and survives cleanup and later cold boots.

## Doctor

```bash
.claude/skills/verify/scripts/doctor.sh
```

Read-only. Exits non-zero on any failure. Pass `--platform android` to check the emulator when no Android run is active. It checks the simulator is booted (on Android, that the FreshPlate AVD runs on `emulator-5584` and the port forwarding is in place), Expo Go 58 is installed, that `:8000` and `:8081` belong to this repo and answer, that `EXPO_PUBLIC_API_URL` in `mobile/.env` is reachable and is either an address of this Mac or the hosted API (it says which), that the Supabase project answers, and that a signed-in session is stored (it prints the user id only, never tokens). Run it first whenever anything looks off.

## Drive

**Taps, swipes and typing** go through the iOS Simulator tool (`mcp__Claude_Code_iOS_Simulator__control`, with `device: "60ACCFBE-1E1D-4C9B-A88E-497999D8DB5F"`), which takes **device points**. On this device the screen is 440 × 956 points and screenshots are 1320 × 2868 pixels, so **point = screenshot pixel ÷ 3**. When an image viewer shows the screenshot scaled down, convert from the original pixel size, not the displayed size.

- `tap` at `x, y`. Tab bar centers (y = 872, computed from the bar's layout): Home x ≈ 67, Inventory x ≈ 169, Recipes x ≈ 271, Profile x ≈ 373. On a 402-pt-wide phone they are at y ≈ 809 (measured on 2027-01-01): Home x ≈ 61, Inventory x ≈ 154, Recipes x ≈ 247, Profile x ≈ 340. The glass bar catches every tap below about y = 820, so scroll content above it before tapping. Re-measure from a screenshot after any tab bar change.
- **First input after a boot fails** with "its input connection is still starting up". Wait about 10 seconds and retry. Then confirm the device is still `Booted` (`xcrun simctl list devices | grep 60ACCFBE`): in the 2026-10-28 proof run the simulator shut down during the tool's first connection. If it did, rerun `launch.sh`, which reuses the running servers, and call the tool's `screenshot` once before the first tap.
- `text` types into the focused field. Tap the field first.
- `swipe` scrolls lists and the recipe carousel. Start more than 4 pt from any edge, or iOS treats it as a system edge gesture.

If the simulator tool isn't available (plain CLI sessions), launch with `VERIFY_SIMULATOR_APP=1` and fall back to `cliclick` on the Simulator window. Activate Simulator before every tap (`osascript -e 'tell application "Simulator" to activate'`), move the mouse between repeated taps at one spot, and compute window coordinates from `CGWindowListCopyWindowInfo` (System Events has no accessibility access here).

### Android

There is no Claude tool for the emulator, so drive it with adb through `adb.sh`, which always targets `emulator-5584`. Android input takes **screen pixels**, the same as `shot.sh`'s PNG (1080 × 2400 on this AVD), so no conversion is needed.

```bash
.claude/skills/verify/scripts/ui.sh find "Inventory"             # "x y  text | label" per match, from the accessibility tree
.claude/skills/verify/scripts/ui.sh tap "Search your fridge"     # taps the first element whose whole text or label matches
.claude/skills/verify/scripts/adb.sh shell input tap 540 1200
.claude/skills/verify/scripts/adb.sh shell input text 'verify-inv-1'          # no spaces; use %s for a space
.claude/skills/verify/scripts/adb.sh shell input keyevent KEYCODE_BACK
.claude/skills/verify/scripts/adb.sh shell cmd uimode night yes                # dark mode; "no" for light
```

Swipe a list row with a slow drag. `input swipe` is too fast for the row's swipe gesture, so the touch lands as a tap and opens the item instead:

```bash
.claude/skills/verify/scripts/adb.sh shell "input motionevent DOWN 900 889; for x in 860 820 780 740 700 660 620 600; do input motionevent MOVE \$x 889; done; input motionevent UP 600 889"
```

Type into a search box one character at a time (`for c in v e r i f y; do adb.sh shell input text "$c"; sleep 0.5; done`). The box filters on every keystroke, and a whole word sent at once loses letters.

After `cmd uimode night`, the app keeps its old theme until Expo Go restarts: run `adb.sh shell am force-stop host.exp.exponent`, then `route.sh <screen>`.

Prefer `ui.sh` over coordinates read off a screenshot. It matches visible text and accessibility labels, the same labels `features/` lists. The `[x, y]` points in `features/` are iOS points; on Android, find the element again with `ui.sh`.

**Jump to a screen** with a deep link when the navigation itself isn't under test:

```bash
.claude/skills/verify/scripts/route.sh inventory      # also: recipes, profile, add-item, item/<uuid>
```

Prove navigation by tapping, not by deep link.

**Visible labels to aim for** are the app's own copy and accessibility labels, listed per feature in `features/`. The simulator tool has no accessibility tree, so find them in a screenshot and tap their center.

## Evidence

These work the same on both platforms and write to the same run directory layout. On Android, `shot.sh` uses `adb exec-out screencap` and `record.sh` uses `screenrecord` on the device, then copies the clip back.

```bash
.claude/skills/verify/scripts/shot.sh <step-name>     # -> .verify/runs/<run>/NN-<step-name>.png
.claude/skills/verify/scripts/record.sh start <name>  # starts <run>/<name>.mp4
.claude/skills/verify/scripts/record.sh stop          # stops it and writes <run>/<name>.gif
python3 -I .claude/skills/verify/scripts/db.py <table> "<postgrest query>"
```

Everything goes in `.verify/runs/<timestamp>-<run-name>/` (gitignored, kept after cleanup). `.verify/current` points at the active run. `api.log` and `metro.log` there hold server output when this run started the servers.

Proof standards:

- Drive the real user path: tap the buttons a user taps. Never call Supabase or the API directly to *cause* the change, and never use test-only setters.
- Capture before, the action, and after. A final screen alone isn't proof.
- Confirm side effects with `db.py`, filtered by `household_id`. For example, an added item shows in `lots` with its food in `foods`, a saved recipe in `saved_recipes`, a cook in `cook_events`. `db.py` is GET-only but uses the backend secret key, which bypasses row-level security, so always filter.
- For API features, quote the matching `api.log` request lines (method, path, status).
- Save `db.py` output into the run directory (`> "$(readlink .verify/current)/<name>.json"`) so the proof survives the session.

### Images for a pull request

The create-pr skill decides how many images a PR gets and how to post them. This section covers how to take them here.

- **Screenshots:** `shot.sh`. For a before shot, launch from a checkout of the base branch.
- **GIFs:** run `record.sh start <name>` right before the action and `record.sh stop` once the result settles. `stop` converts the clip with `scripts/gif.swift`, which uses macOS's own video and image frameworks, so ffmpeg isn't needed. The GIF is 440 px wide at 10 frames per second. Set `GIF_FPS` or `GIF_WIDTH` lower if it comes out over 5 MB.
- **Personal data:** the household is real. Keep real item names, the greeting with Brandon's name, and emails out of frame, or crop them out before posting.

## Cleanup

```bash
.claude/skills/verify/scripts/cleanup.sh
```

It stops only the API and Metro process groups that `launch.sh` started, and shuts down the simulator or emulator only if `launch.sh` booted it. On Android it also removes the `adb reverse` rules that `launch.sh` set. If another checkout holds the lock, it leaves the emulator and its forwarding alone. It releases the lock for both platforms. It never deletes `.verify/runs/`. Remove any `verify-…` items the run created through the app's own delete flow before cleanup, and capture that too. Run cleanup after every failed attempt as well, so retries start clean.

## Feature map

`features/README.md` indexes the user-facing features with a recipe for each. Drive every entry point a feature lists. Proving one convenient path doesn't prove the others. Keep the map current with `/maintain-verification-skill` when screens change.

## Known traps

- **Supabase pauses.** The free-tier project pauses after about a week without traffic. Home then stays on its gray placeholder bars with a "Network request failed" toast, and the doctor reports Supabase unreachable. `supabase projects list -o json` shows `INACTIVE`. Only Brandon restores it, from the Supabase dashboard.
- **New dependencies after a pull.** Metro exits with `"<package>" is added as a dependency … but it doesn't seem to be installed`. Run `npm install` in `mobile/` (and `venv/bin/pip install -r requirements.txt` in `backend/` for Python changes), then cleanup and launch again.
- **Hosted API URL.** When `mobile/.env` points the app at the hosted API, the app never calls the local server on `:8000`. To test a backend change, point it at this Mac and launch again.
- **LAN API URL.** `mobile/.env` can point the app at the Mac's LAN IP. After a network change the doctor flags it. Fix the IP and restart Metro (cleanup, launch), because Expo inlines env values at bundle time.
- **Expo Go version.** Expo Go must stay on 58.x to match SDK 58. Other simulators on this Mac have Expo Go 57 and no signed-in session.
- **Links from a closed app.** On iOS, a deep link that starts Expo Go 58 opens Home instead of the linked screen. Open the app first, then run `route.sh`.
- **Ports taken by another project.** Another project on this Mac also uses `:8000` and `:8081`. `launch.sh` refuses to reuse or stop a server that doesn't run from this checkout. Pick free ports for the whole run instead, for example `export API_PORT=8010 METRO_PORT=8091` before `launch.sh`, and keep the same exports for every helper until `cleanup.sh`.
- **Android differences.** `screenrecord` stops by itself after 3 minutes, so keep clips short. The emulator shows Android's own back button and system bars, and the app's dark theme follows `cmd uimode night` after Expo Go restarts. Apple sign-in doesn't exist on Android; the login screen offers Google only.
- **Code edits.** Metro hot-reloads JS edits. For changes to `.env`, `app.json` or native config, cleanup and launch again.

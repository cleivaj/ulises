# Ulises Mobile (Capacitor)

This app does **not** contain a separate frontend. It is a Capacitor 9 shell that embeds
the static export produced by `apps/web` (`../web/out`).

## Prerequisites

- Android: Android Studio + JDK 17+
- iOS: macOS + Xcode 16+

## Generate the native projects (one time)

```bash
# from the repo root
npm install
npm run build:shared
npm run add:android -w @ulises/mobile   # creates apps/mobile/android
npm run add:ios -w @ulises/mobile       # creates apps/mobile/ios (macOS only)
```

`android/` and `ios/` are gitignored.

## Sync the web build into the shell

```bash
npm run mobile:sync      # builds @ulises/web and runs `cap sync`
```

## Open native IDE

```bash
npm run open:android -w @ulises/mobile
npm run open:ios -w @ulises/mobile
```

## Important notes

- `NEXT_PUBLIC_API_URL` is inlined into the web bundle at build time. For a device build
  point it at an API reachable from the device (LAN IP or HTTPS domain), e.g.
  `NEXT_PUBLIC_API_URL=https://api.example.com/api/v1 npm run mobile:sync`.
- The API must allow the Capacitor origins in CORS and the storage bucket must allow
  `PUT/GET/HEAD` from `capacitor://localhost` and `https://localhost` (see the root
  README's R2 CORS section).
- Use HTTPS in production; Android blocks cleartext HTTP by default (`useCleartextTraffic`
  is only for local testing).

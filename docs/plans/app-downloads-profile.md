# App downloads in Profile & settings

## Problem and goal
Users signed in on another browser/PC had no way to download the native apps after the
download link was only visible on auth/sidebar surfaces. Goal: provide Android APK and
Linux AppImage download actions from Profile & settings.

## Scope
- In scope: move app download entry points into Profile & settings; expose both APK and
  AppImage links via the existing API proxy endpoints.
- Out of scope: new release channels, Windows/macOS builds, version detection in the modal.

## Flow and UX
Profile & settings gains an "Apps & downloads" section (hidden inside the native Android
app). Each option opens the server download URL (APK via `/api/v1/mobile/apk`, AppImage via
`/api/v1/desktop/appimage`) through the platform external-open helper, so browser downloads
work and desktop Tauri opens the system browser.

## Data, API, permissions
No schema/API changes. Uses existing public endpoints. Links are derived from
`NEXT_PUBLIC_FRONT_URL` with optional env overrides, matching `ANDROID_APK_URL`.

## Architecture decision
Reuse `openExternalUrl` instead of raw anchors so Tauri opens the system browser rather
than navigating the webview. Remove unused `ApkDownloadLink` from sidebar/auth to avoid
duplicated surfaces.

## Risks and mitigation
- Download URLs depend on frontend build env; default relative/API front URL pattern same as
  existing APK link.
- Native Android hides the section to avoid self-download confusion.

## Verification and rollback
Typecheck, lint, API/shared tests, clean static web build. Rollback: restore
`ApkDownloadLink` usages and remove the modal section.

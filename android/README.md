# BillOps360 for Android

A shell around the live web application, for the one thing a browser
cannot do.

## Why it exists

Web Bluetooth reaches Bluetooth **Low Energy** and nothing else. A great
many thermal printers speak only Bluetooth **Classic**, over the Serial
Port Profile — the Woosim WSP-R241 among them, whose own status slip
prints `BT BAUD = 230400 BPS`, which is a serial port's idea and not a
Low Energy one. Those printers pair in Android's settings and are then
invisible to every browser, however it is configured.

This app opens that socket natively. That is all it adds.

## What it does not do

It does not contain a copy of the shop. It loads
`https://thermoxsolutions.github.io/billops360-web/` — the same address,
the same account, the same bills. A change pushed to the web is on every
phone the next time the app is opened, with no new APK to build and no
two versions to keep in step.

So this folder only needs rebuilding when the Android side itself
changes, which is why the workflow watches `android/**`.

## Building

Nothing to install: push to `main` and GitHub Actions builds it, because
its runners already carry the Android SDK. The APK is attached to the
run under **BillOps360-apk**.

To build on a machine that has the SDK:

```
cd android
BILLOPS_KEYSTORE=/path/to/release.jks \
BILLOPS_KEYSTORE_PASSWORD=... \
BILLOPS_KEY_ALIAS=billops360 \
BILLOPS_KEY_PASSWORD=... \
gradle assembleRelease
# app/build/outputs/apk/release/app-release.apk
```

## Signing, and why it matters more than it sounds

For its first two versions this was published as a **debug** build. It
was properly signed — the workflow checked that, and it passed — but it
was signed with the `Android Debug` certificate that ships inside every
copy of the Android SDK, and the manifest carried
`android:debuggable="true"`.

Realme (ColorOS) and Poco (HyperOS) will not install that from a browser
download. Neither will Play Protect allow it. Three phones across two
brands turned it away, and not one of them named the reason: what the
owner saw was the package installer crashing. Every check in the
workflow asked whether the APK was signed. None asked *by whom*. Two now
do, and a release that is debuggable or debug-signed fails the build.

The release key is **not** in this repository and must never be. It is
held in the repository's Actions secrets:

| Secret | What it holds |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | the keystore file, base64 on one line |
| `ANDROID_KEYSTORE_PASSWORD` | its password |
| `ANDROID_KEY_ALIAS` | `billops360` |
| `ANDROID_KEY_PASSWORD` | the key's password |

Without them the build stops and says so, rather than falling back to
the debug key — falling back is exactly how the wrong APK shipped.

**Use a 2048-bit key.** The size decides the signature algorithm, and that
decides whether a phone will take the file at all. At 4096 bits apksigner
picks RSASSA-PKCS1-v1_5 with SHA2-512 for the v2 and v3 blocks; the APK then
carries `X-Android-APK-Signed: 2, 3`, which forbids falling back to the old
JAR signature, so a device whose verifier will not do SHA-512 has no way
through and refuses with `App not installed` and nothing else. Version 1.0.2
was signed that way and three phones turned it down. The build checks the
key size now and fails above 3072 bits.

Keep the keystore safe. Lose it and a new version cannot install over an
old one: every phone would have to uninstall first.

## The bridge

`BtBridge` is exposed to the page as `window.BillOpsBT`:

| Call | Answers |
|---|---|
| `version()` | `{ok, bridge, transport}` — how the web side knows it is in here |
| `devices()` | `{ok, devices:[{name, address}]}` — what the phone is paired with |
| `print(address, base64)` | `{ok}` or `{ok:false, message}` |
| `disconnect(address)` | lets a printer go |

The bytes are the same ESC/POS every other printer gets; only the wire
differs. Pairing stays in Android's own Bluetooth settings on purpose —
it needs the PIN printed on the printer, and that is a screen every
shopkeeper has already seen.

## Signing

The workflow builds a debug-signed APK, which installs by hand on the
shop's own phones. A Play Store release needs a signing key; that key
belongs to the shop and must never be committed here.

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
gradle assembleDebug
# app/build/outputs/apk/debug/app-debug.apk
```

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

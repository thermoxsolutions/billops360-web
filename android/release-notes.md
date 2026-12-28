### 1.3.0

**Install this one over the old app. Nothing is lost, and nobody is signed out.**

- **USB printers.** Connect a thermal printer with an OTG adapter, open
  Settings, Printers, Add a printer, and pick it under **USB cable**. The phone
  asks once whether TX360 may use it.
- **Wi-Fi and LAN printers, without RawBT.** Choose **Wi-Fi or LAN** and tap
  **Find printers on this Wi-Fi**. It also works when the shop's router has no
  internet.
- **Scanners.** Plugging in or pairing a barcode scanner no longer restarts the
  screen, so a half-made bill stays where it is.

### 1.2.0

**Install this one over the old app. Nothing is lost, and nobody is signed out.**

- TX360 now opens at its own address, **tx360.thermoxsolutions.in**. The first
  time, the app opens the old address once: it sends any bill that was still
  waiting, takes your sign-in and your printers along, and moves by itself.

### 1.1.0

**Install this one over the old app. Nothing is lost, and nobody is signed out.**

- **Printing no longer freezes the screen.** With the printer off or out of
  range the old app stopped dead for up to twelve seconds on every bill and
  every KOT. It now prints behind the screen and says plainly when the printer
  cannot be reached.
- **More printers connect.** "read failed, socket might closed or timeout" came
  from printers that were switched on but do not answer the usual way. The app
  now tries the two other ways as well.
- **Reports, the shift handover and the Z report print**, and can be saved or
  sent to WhatsApp or WhatsApp Business as a PDF or an Excel file.
- The Call button, WhatsApp links and UPI open in their own apps.
- An item's photo can be taken or chosen from inside the app, and the barcode
  camera works.

### 1.0.4

The app is now called **TX360**. Nothing else changed: it is the same app, and
the package id is the same, so it installs straight over 1.0.3 without
uninstalling first.

### If a phone refuses to install it

Almost always the phone, not the file. One phone we tested refused every APK,
including an empty 9 KB test app. The reason, from the phone's own log:

    java.lang.SecurityException: Can't install packages while in secure FRP

That is Factory Reset Protection. A phone that was reset and whose setup was
never finished blocks every install, and shows nothing but a flash of
"Installing..." before giving up. To check it, with the phone on USB:

    adb shell settings get secure secure_frp_mode

`1` means the phone is in that state. Finishing the phone's setup properly
clears it. Nothing on the phone is lost either way.

### Download

**[TX360.apk](https://tx360.thermoxsolutions.in/TX360.apk)** — open this on the phone itself.

Android will ask whether to allow installing from the browser, because this
does not come from the Play Store. Allow it for that browser once.

**If 1.0.1 or 1.0.2 would not install, that was this file's fault and not
your phone's.** It was built as a debug version, signed with
the test key that ships inside the Android SDK. Realme, Poco and anything
else running ColorOS or HyperOS refuse such a file, and report it as the
package installer crashing rather than as anything about the file. From
1.0.2 it is a proper release, signed with TX360's own key.

1.0.2 still would not install, for a second and quite separate reason: the
key was 4096 bits, which makes the signing tool choose SHA-512 for the v2
and v3 signatures. The file then says those signatures must be the ones
checked, so a phone whose verifier will not do SHA-512 has no way through -
and says only "App not installed". From 1.0.3 the key is 2048 bits and the
signature SHA-256, which is what nearly every Android app uses.

### What it is for

A great many thermal printers speak Bluetooth **Classic**, not Low Energy.
The Woosim WSP-R241 is one of them — its own status slip prints a baud rate,
which is a serial port's idea and not a Low Energy one. A browser cannot open
that kind of connection, however it is set up, so such a printer pairs in
Android and is then invisible to every browser. This app opens it natively.
That is the only thing it adds.

Everything else is the web application you already use, loaded from where it
already lives: the same account, the same bills. A change made on the web
reaches this app the next time it is opened — there is no second version to
keep up to date and no new file to install.

### Setting up the printer

1. Android Settings → Bluetooth → pair the printer. The PIN is printed on the
   printer's own status slip; on the WSP-R241 it is 12345.
2. In the app: Settings → Printers → Add a printer
3. Route → **Bluetooth (paired in Android)**, then pick it from the list
4. Test

If the print comes out faint, the printer's own menu has a density setting.
Turn it to HIGH.

### Installing on a shop's phones

The same file installs on as many phones as the shop has. Each phone pairs
its own printer; nothing else needs setting up, because the account and the
bills come from the web.

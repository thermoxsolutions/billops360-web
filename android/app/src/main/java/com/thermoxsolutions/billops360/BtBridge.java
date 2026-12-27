package com.thermoxsolutions.billops360;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.util.concurrent.ConcurrentHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * The one thing a browser cannot do.
 *
 * Web Bluetooth reaches Low Energy and nothing else. A great many thermal
 * printers - the Woosim WSP-R241 among them, whose own status slip prints
 * "BT BAUD = 230400 BPS", a serial port's idea and not a Low Energy one -
 * speak only Bluetooth Classic over the Serial Port Profile. To those
 * printers a browser is blind, however it is configured, and that is the
 * entire reason this application exists: everything else the shop uses is
 * the same web application, loaded from the same place, signed into the
 * same account.
 *
 * So this class is deliberately small. It lists the printers the phone has
 * already been paired with, and it writes bytes to one of them. It builds
 * no receipts and knows nothing about bills; the ESC/POS arrives already
 * formed, from the same code that drives every other printer.
 */
public class BtBridge {

    /** The well-known Serial Port Profile UUID. Every SPP printer answers here. */
    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    /* A socket is kept per printer between jobs. Opening one costs a second
       or more, which is a second a customer spends waiting at the counter
       for every single bill. */
    private final Map<String, BluetoothSocket> open = new ConcurrentHashMap<>();

    /* Printing happens here, one job after another, and never on the
       page's own thread. A call into this class from the page stops the
       page until it returns, and opening a printer that is switched off
       takes Android up to twelve seconds to give up on - so the whole till
       froze for twelve seconds, on every bill, for want of a printer. */
    private final ExecutorService printing = Executors.newSingleThreadExecutor();
    private final ScheduledExecutorService clock = Executors.newSingleThreadScheduledExecutor();
    private final Handler page = new Handler(Looper.getMainLooper());
    private final WebView web;

    /** How long one attempt at a printer may take before it is given up. */
    private static final int CONNECT_MS = 5000;

    BtBridge(WebView web) {
        this.web = web;
    }

    /** What went wrong, in a word the page can choose its sentence by. */
    private static final class Trouble extends Exception {
        final String code;
        Trouble(String code, String message) { super(message); this.code = code; }
    }

    /**
     * The printers this phone is already paired with.
     *
     * Pairing itself is left to Android's own Bluetooth settings on
     * purpose: it needs the PIN printed on the printer, it is a screen
     * every shopkeeper has seen before, and reimplementing it here would
     * only be a worse version of it.
     */
    @JavascriptInterface
    public String devices() {
        JSONArray out = new JSONArray();
        try {
            BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
            if (adapter == null) return error("This phone has no Bluetooth.");
            if (!adapter.isEnabled()) return error("Bluetooth is switched off.");

            Set<BluetoothDevice> paired = adapter.getBondedDevices();
            for (BluetoothDevice dev : paired) {
                JSONObject one = new JSONObject();
                one.put("name", dev.getName() == null ? dev.getAddress() : dev.getName());
                one.put("address", dev.getAddress());
                out.put(one);
            }
            JSONObject wrap = new JSONObject();
            wrap.put("ok", true);
            wrap.put("devices", out);
            return wrap.toString();
        } catch (SecurityException err) {
            return error("Allow nearby devices for TX360 in Android settings.");
        } catch (Exception err) {
            return error(String.valueOf(err.getMessage()));
        }
    }

    /**
     * Send a finished ESC/POS job to one printer, and wait for it.
     *
     * Kept for a page that does not know the other way yet. printAsync is
     * the one to use.
     *
     * @param address the printer's Bluetooth address, from devices()
     * @param base64  the job, as the web side built it
     */
    @JavascriptInterface
    public String print(String address, String base64) {
        return send(address, base64);
    }

    /**
     * The same, without the page waiting.
     *
     * Returns at once. When the job is done, or has failed, the page's own
     * window.__txPrinted(job, answer) is called with what happened.
     */
    @JavascriptInterface
    public String printAsync(final String address, final String base64, final String job) {
        printing.execute(new Runnable() {
            @Override public void run() {
                final String answer = send(address, base64);
                page.post(new Runnable() {
                    @Override public void run() {
                        web.evaluateJavascript("window.__txPrinted && window.__txPrinted("
                            + JSONObject.quote(job) + "," + answer + ")", null);
                    }
                });
            }
        });
        return "{\"ok\":true}";
    }

    private synchronized String send(String address, String base64) {
        try {
            byte[] job = Base64.decode(base64, Base64.DEFAULT);
            BluetoothSocket held = open.get(address);
            boolean reused = held != null && held.isConnected();
            try {
                write(socketFor(address), job);
            } catch (java.io.IOException gone) {
                /* A held connection to a printer that has since been
                   switched off and on again still says it is connected, and
                   fails on the first byte. Open it afresh and send once
                   more - but only then, or a job that did go through would
                   come out twice. */
                drop(address);
                if (!reused) throw gone;
                write(socketFor(address), job);
            }
            return "{\"ok\":true}";
        } catch (SecurityException err) {
            return error("NO_PERMISSION", "Allow nearby devices for TX360 in Android settings.");
        } catch (Trouble err) {
            drop(address);
            return error(err.code, err.getMessage());
        } catch (Exception err) {
            /* A socket that failed is no good to the next job either. */
            drop(address);
            return error("NOT_REACHED", String.valueOf(err.getMessage()));
        }
    }

    private void write(BluetoothSocket socket, byte[] job) throws Exception {
        OutputStream stream = socket.getOutputStream();
        /* The same reason the browser side sends small pieces: a printer
           feeds paper far slower than a radio delivers bytes, and one that
           is handed more than it can hold drops the rest. Classic carries
           far more per packet than Low Energy, so the pieces can be bigger
           - but they still have to be paced. */
        final int CHUNK = 1024;
        for (int at = 0; at < job.length; at += CHUNK) {
            int end = Math.min(at + CHUNK, job.length);
            stream.write(job, at, end - at);
            stream.flush();
            if (end < job.length) Thread.sleep(20);
        }
    }

    /** Let go of a printer, so the next job opens it afresh. */
    @JavascriptInterface
    public String disconnect(String address) {
        drop(address);
        return "{\"ok\":true}";
    }

    /** What the web side checks for to know it is running inside this app. */
    @JavascriptInterface
    public String version() {
        return "{\"ok\":true,\"bridge\":2,\"transport\":\"bluetooth-classic\"}";
    }

    /**
     * An open connection to one printer.
     *
     * Three ways are tried. Most printers answer the first. A good many
     * cheap ones refuse a secure connection and answer the second, and a
     * few do not publish the serial service at all and only answer on
     * channel 1 - those two are what "read failed, socket might closed or
     * timeout, read ret: -1" usually means, from a printer that is
     * switched on and sitting right there.
     */
    private BluetoothSocket socketFor(String address) throws Exception {
        BluetoothSocket held = open.get(address);
        if (held != null && held.isConnected()) return held;
        drop(address);

        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null) throw new Trouble("NO_BLUETOOTH", "This phone has no Bluetooth.");
        if (!adapter.isEnabled()) throw new Trouble("BT_OFF", "Bluetooth is switched off.");

        BluetoothDevice dev = adapter.getRemoteDevice(address);
        if (dev.getBondState() != BluetoothDevice.BOND_BONDED) {
            throw new Trouble("NOT_PAIRED", "That printer is not paired with this phone.");
        }
        /* Discovery and a connection attempt fight each other for the radio,
           and discovery wins, which shows up as a connect that times out for
           no visible reason. */
        try { adapter.cancelDiscovery(); } catch (SecurityException ignored) { /* no scan permission */ }

        Exception last = null;
        for (int way = 0; way < 3; way++) {
            BluetoothSocket socket = null;
            final long began = System.currentTimeMillis();
            try {
                if (way == 0) socket = dev.createRfcommSocketToServiceRecord(SPP);
                else if (way == 1) socket = dev.createInsecureRfcommSocketToServiceRecord(SPP);
                else socket = (BluetoothSocket) dev.getClass()
                        .getMethod("createRfcommSocket", int.class).invoke(dev, 1);
                connect(socket);
                open.put(address, socket);
                return socket;
            } catch (SecurityException err) {
                throw err;
            } catch (Exception err) {
                last = err;
                if (socket != null) try { socket.close(); } catch (Exception ignored) { /* gone */ }
                /* A printer that is off takes the full wait to say nothing.
                   Asking it twice more in other ways only makes somebody
                   stand there three times as long. */
                if (System.currentTimeMillis() - began >= CONNECT_MS - 500) break;
            }
        }
        throw new Trouble("NOT_REACHED", last == null ? "No answer." : String.valueOf(last.getMessage()));
    }

    /** connect() with a limit. Closing the socket is the only way to stop one. */
    private void connect(final BluetoothSocket socket) throws Exception {
        ScheduledFuture<?> limit = clock.schedule(new Runnable() {
            @Override public void run() {
                try { socket.close(); } catch (Exception ignored) { /* already closed */ }
            }
        }, CONNECT_MS, TimeUnit.MILLISECONDS);
        try {
            socket.connect();
        } finally {
            limit.cancel(false);
        }
    }

    private void drop(String address) {
        BluetoothSocket held = open.remove(address);
        if (held == null) return;
        try {
            held.close();
        } catch (Exception ignored) {
            /* Already gone, which is what was wanted. */
        }
    }

    private String error(String message) { return error("FAILED", message); }

    private String error(String code, String message) {
        try {
            JSONObject out = new JSONObject();
            out.put("ok", false);
            out.put("code", code);
            out.put("message", message == null ? "Printing failed." : message);
            return out.toString();
        } catch (Exception err) {
            return "{\"ok\":false,\"message\":\"Printing failed.\"}";
        }
    }
}

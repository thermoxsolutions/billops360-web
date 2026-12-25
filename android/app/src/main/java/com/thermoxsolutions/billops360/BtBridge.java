package com.thermoxsolutions.billops360;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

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
    private final Map<String, BluetoothSocket> open = new HashMap<>();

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
            return error("Allow nearby devices for BillOps360 in Android settings.");
        } catch (Exception err) {
            return error(String.valueOf(err.getMessage()));
        }
    }

    /**
     * Send a finished ESC/POS job to one printer.
     *
     * @param address the printer's Bluetooth address, from devices()
     * @param base64  the job, as the web side built it
     */
    @JavascriptInterface
    public String print(String address, String base64) {
        try {
            byte[] job = Base64.decode(base64, Base64.DEFAULT);
            OutputStream stream = streamFor(address).getOutputStream();

            /* The same reason the browser side sends small pieces: a printer
               feeds paper far slower than a radio delivers bytes, and one
               that is handed more than it can hold drops the rest. Classic
               carries far more per packet than Low Energy, so the pieces can
               be bigger - but they still have to be paced. */
            final int CHUNK = 1024;
            for (int at = 0; at < job.length; at += CHUNK) {
                int end = Math.min(at + CHUNK, job.length);
                stream.write(job, at, end - at);
                stream.flush();
                if (end < job.length) Thread.sleep(20);
            }
            return "{\"ok\":true}";
        } catch (SecurityException err) {
            return error("Allow nearby devices for BillOps360 in Android settings.");
        } catch (Exception err) {
            /* A socket that failed is no good to the next job either. */
            drop(address);
            return error(String.valueOf(err.getMessage()));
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
        return "{\"ok\":true,\"bridge\":1,\"transport\":\"bluetooth-classic\"}";
    }

    private BluetoothSocket streamFor(String address) throws Exception {
        BluetoothSocket held = open.get(address);
        if (held != null && held.isConnected()) return held;
        drop(address);

        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null) throw new Exception("This phone has no Bluetooth.");
        if (!adapter.isEnabled()) throw new Exception("Bluetooth is switched off.");

        BluetoothDevice dev = adapter.getRemoteDevice(address);
        BluetoothSocket socket = dev.createRfcommSocketToServiceRecord(SPP);
        /* Discovery and a connection attempt fight each other for the radio,
           and discovery wins, which shows up as a connect that times out for
           no visible reason. */
        adapter.cancelDiscovery();
        socket.connect();
        open.put(address, socket);
        return socket;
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

    private String error(String message) {
        try {
            JSONObject out = new JSONObject();
            out.put("ok", false);
            out.put("message", message == null ? "Printing failed." : message);
            return out.toString();
        } catch (Exception err) {
            return "{\"ok\":false,\"message\":\"Printing failed.\"}";
        }
    }
}

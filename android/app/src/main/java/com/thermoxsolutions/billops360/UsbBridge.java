package com.thermoxsolutions.billops360;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * A printer on a cable.
 *
 * Chrome can open a USB printer by itself; a page inside an app cannot, so
 * a printer on an OTG cable worked in one and not in the other. This opens
 * it the way Android means it to be opened: ask once, claim the printer,
 * and write the same bytes every other printer gets.
 *
 * Android gives a device a new name each time it is plugged in, so a
 * printer is remembered by what it is - its maker and its model - and by
 * its place among others exactly like it.
 */
public class UsbBridge {

    private static final String ALLOWED = "com.thermoxsolutions.billops360.USB_ALLOWED";

    /** How long the question "allow TX360 to use this printer?" may stand. */
    private static final int ASK_SECONDS = 60;
    private static final int WRITE_MS = 6000;
    private static final int CHUNK = 8192;

    private final Activity activity;
    private final WebView web;
    private final UsbManager usb;
    private final ExecutorService printing = Executors.newSingleThreadExecutor();
    private final Map<String, Link> open = new ConcurrentHashMap<>();
    private volatile CountDownLatch asking;

    /** An open printer. */
    private static final class Link {
        final UsbDevice device;
        final UsbDeviceConnection wire;
        final UsbInterface face;
        final UsbEndpoint out;
        Link(UsbDevice device, UsbDeviceConnection wire, UsbInterface face, UsbEndpoint out) {
            this.device = device; this.wire = wire; this.face = face; this.out = out;
        }
    }

    private final BroadcastReceiver heard = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            String what = String.valueOf(intent.getAction());
            if (ALLOWED.equals(what)) {
                CountDownLatch waiting = asking;
                if (waiting != null) waiting.countDown();
            } else if (UsbManager.ACTION_USB_DEVICE_DETACHED.equals(what)) {
                /* The cable is out. What was open is no good any more, and
                   holding on to it would fail the next bill. */
                for (String key : new ArrayList<>(open.keySet())) {
                    Link link = open.get(key);
                    if (link != null && !usb.getDeviceList().containsKey(link.device.getDeviceName())) drop(key);
                }
                tell("out");
            } else if (UsbManager.ACTION_USB_DEVICE_ATTACHED.equals(what)) {
                tell("in");
            }
        }
    };

    UsbBridge(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        this.usb = (UsbManager) activity.getSystemService(Context.USB_SERVICE);
        IntentFilter wanted = new IntentFilter(ALLOWED);
        wanted.addAction(UsbManager.ACTION_USB_DEVICE_ATTACHED);
        wanted.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED);
        if (Build.VERSION.SDK_INT >= 33) {
            activity.registerReceiver(heard, wanted, Context.RECEIVER_NOT_EXPORTED);
        } else {
            activity.registerReceiver(heard, wanted);
        }
    }

    /** The app is closing. */
    void close() {
        try { activity.unregisterReceiver(heard); } catch (Exception ignored) { /* never registered */ }
        for (String key : new ArrayList<>(open.keySet())) drop(key);
        printing.shutdown();
    }

    private void tell(final String what) {
        web.post(new Runnable() {
            @Override public void run() {
                web.evaluateJavascript("window.__txUsb && window.__txUsb(" + JSONObject.quote(what) + ")", null);
            }
        });
    }

    /** What is plugged in that could print. */
    @JavascriptInterface
    public String devices() {
        if (usb == null) return Answers.error("NO_USB", "This phone cannot use USB devices.");
        try {
            JSONArray out = new JSONArray();
            List<UsbDevice> all = plugged();
            for (int i = 0; i < all.size(); i++) {
                UsbDevice dev = all.get(i);
                UsbInterface face = printingFace(dev);
                if (face == null) continue;
                JSONObject one = new JSONObject();
                one.put("key", keyOf(all, i));
                one.put("name", nameOf(dev));
                one.put("printer", face.getInterfaceClass() == UsbConstants.USB_CLASS_PRINTER);
                one.put("allowed", usb.hasPermission(dev));
                out.put(one);
            }
            JSONObject wrap = new JSONObject();
            wrap.put("ok", true);
            wrap.put("devices", out);
            return wrap.toString();
        } catch (Exception err) {
            return Answers.error("FAILED", String.valueOf(err.getMessage()));
        }
    }

    /** Ask for a printer once, while somebody is looking at the screen. */
    @JavascriptInterface
    public String allow(final String key, final String job) {
        printing.execute(new Runnable() {
            @Override public void run() {
                String answer;
                try {
                    ask(find(key));
                    answer = Answers.OK;
                } catch (Answers.Trouble err) {
                    answer = Answers.error(err.code, err.getMessage());
                } catch (Exception err) {
                    answer = Answers.error("FAILED", String.valueOf(err.getMessage()));
                }
                answer(job, answer);
            }
        });
        return Answers.OK;
    }

    /** Send a finished job. window.__txPrinted(job, answer) says how it went. */
    @JavascriptInterface
    public String printAsync(final String key, final String base64, final String job) {
        printing.execute(new Runnable() {
            @Override public void run() { answer(job, send(key, base64)); }
        });
        return Answers.OK;
    }

    @JavascriptInterface
    public String version() { return "{\"ok\":true,\"bridge\":1,\"transport\":\"usb\"}"; }

    private void answer(final String job, final String said) {
        web.post(new Runnable() {
            @Override public void run() {
                web.evaluateJavascript("window.__txPrinted && window.__txPrinted("
                        + JSONObject.quote(job) + "," + said + ")", null);
            }
        });
    }

    private String send(String key, String base64) {
        try {
            byte[] job = Base64.decode(base64, Base64.DEFAULT);
            boolean held = open.containsKey(key);
            int gone = write(linkFor(key), job, 0);
            if (gone == 0 && held) {
                /* It was open from the bill before and has been switched off
                   and on since. Nothing of this one went out, so it can be
                   sent again without coming out twice. */
                drop(key);
                gone = write(linkFor(key), job, 0);
            }
            if (gone < job.length) {
                drop(key);
                throw new Answers.Trouble(gone == 0 ? "NOT_REACHED" : "STOPPED",
                        "Sent " + gone + " of " + job.length + " bytes.");
            }
            return Answers.OK;
        } catch (Answers.Trouble err) {
            return Answers.error(err.code, err.getMessage());
        } catch (Exception err) {
            drop(key);
            return Answers.error("NOT_REACHED", String.valueOf(err.getMessage()));
        }
    }

    /** Returns how much of the job the printer took. */
    private int write(Link link, byte[] job, int from) {
        int at = from;
        while (at < job.length) {
            int size = Math.min(CHUNK, job.length - at);
            int went = link.wire.bulkTransfer(link.out, job, at, size, WRITE_MS);
            if (went <= 0) break;
            at += went;
        }
        return at;
    }

    private Link linkFor(String key) throws Exception {
        Link held = open.get(key);
        if (held != null) return held;
        UsbDevice dev = find(key);
        ask(dev);
        UsbInterface face = printingFace(dev);
        if (face == null) throw new Answers.Trouble("NOT_A_PRINTER", "That USB device has nothing to print to.");
        UsbDeviceConnection wire = usb.openDevice(dev);
        if (wire == null) throw new Answers.Trouble("NOT_REACHED", "The printer could not be opened.");
        if (!wire.claimInterface(face, true)) {
            wire.close();
            throw new Answers.Trouble("NOT_REACHED", "Another app is using the printer.");
        }
        if (face.getAlternateSetting() != 0) wire.setInterface(face);
        Link link = new Link(dev, wire, face, outOf(face));
        open.put(key, link);
        return link;
    }

    private void drop(String key) {
        Link link = open.remove(key);
        if (link == null) return;
        try { link.wire.releaseInterface(link.face); } catch (Exception ignored) { /* the cable is out */ }
        try { link.wire.close(); } catch (Exception ignored) { /* already closed */ }
    }

    /** Android asks the person; this waits for the answer. Never on the page's thread. */
    private void ask(UsbDevice dev) throws Exception {
        if (usb.hasPermission(dev)) return;
        CountDownLatch latch = new CountDownLatch(1);
        asking = latch;
        Intent back = new Intent(ALLOWED).setPackage(activity.getPackageName());
        /* Android writes the answer into this intent, so it has to be one
           that can be written into. It names this app and nothing else. */
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0;
        usb.requestPermission(dev, PendingIntent.getBroadcast(activity, 0, back, flags));
        latch.await(ASK_SECONDS, TimeUnit.SECONDS);
        asking = null;
        if (!usb.hasPermission(dev)) {
            throw new Answers.Trouble("USB_DENIED", "Permission for the USB printer was not given.");
        }
    }

    private List<UsbDevice> plugged() {
        List<UsbDevice> all = new ArrayList<>(usb.getDeviceList().values());
        Collections.sort(all, new Comparator<UsbDevice>() {
            @Override public int compare(UsbDevice a, UsbDevice b) {
                return a.getDeviceName().compareTo(b.getDeviceName());
            }
        });
        return all;
    }

    private static String keyOf(List<UsbDevice> all, int at) {
        UsbDevice dev = all.get(at);
        int before = 0;
        for (int i = 0; i < at; i++) {
            if (all.get(i).getVendorId() == dev.getVendorId()
                    && all.get(i).getProductId() == dev.getProductId()) before++;
        }
        return dev.getVendorId() + ":" + dev.getProductId() + ":" + before;
    }

    private UsbDevice find(String key) throws Answers.Trouble {
        if (usb == null) throw new Answers.Trouble("NO_USB", "This phone cannot use USB devices.");
        List<UsbDevice> all = plugged();
        for (int i = 0; i < all.size(); i++) if (keyOf(all, i).equals(key)) return all.get(i);
        throw new Answers.Trouble("USB_GONE", "The printer is not plugged in.");
    }

    private static String nameOf(UsbDevice dev) {
        String maker = dev.getManufacturerName();
        String model = dev.getProductName();
        String both = ((maker == null ? "" : maker.trim()) + " " + (model == null ? "" : model.trim())).trim();
        return both.isEmpty() ? "USB printer" : both;
    }

    /** The part of a device that takes a job: the printer class if it has one. */
    private static UsbInterface printingFace(UsbDevice dev) {
        UsbInterface other = null;
        for (int i = 0; i < dev.getInterfaceCount(); i++) {
            UsbInterface face = dev.getInterface(i);
            if (outOf(face) == null) continue;
            int kind = face.getInterfaceClass();
            if (kind == UsbConstants.USB_CLASS_PRINTER) return face;
            /* Unbranded boards call themselves "vendor specific". A pen drive,
               a network card or a camera is never a printer. */
            if (kind == UsbConstants.USB_CLASS_VENDOR_SPEC && other == null) other = face;
        }
        return other;
    }

    private static UsbEndpoint outOf(UsbInterface face) {
        for (int i = 0; i < face.getEndpointCount(); i++) {
            UsbEndpoint end = face.getEndpoint(i);
            if (end.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK
                    && end.getDirection() == UsbConstants.USB_DIR_OUT) return end;
        }
        return null;
    }
}

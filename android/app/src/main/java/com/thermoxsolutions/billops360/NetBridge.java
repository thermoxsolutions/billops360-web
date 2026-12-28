package com.thermoxsolutions.billops360;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * A printer on the shop's own network.
 *
 * No web page can open a plain connection to another machine, which is
 * what every Wi-Fi and LAN printer listens for on port 9100. Until now
 * that took a second app, RawBT. This opens it directly.
 *
 * It only ever talks to an address inside the shop's own network. Nothing
 * a page says can make it reach out to the internet.
 */
public class NetBridge {

    static final int PORT = 9100;
    private static final int CONNECT_MS = 3500;
    private static final int LOOK_MS = 600;
    private static final int LOOKING_AT_ONCE = 48;

    private final WebView web;
    private final ConnectivityManager networks;
    private final ExecutorService printing = Executors.newSingleThreadExecutor();

    NetBridge(Context context, WebView web) {
        this.web = web;
        this.networks = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
    }

    @JavascriptInterface
    public String version() { return "{\"ok\":true,\"bridge\":1,\"transport\":\"network\"}"; }

    /** Send a finished job. window.__txPrinted(job, answer) says how it went. */
    @JavascriptInterface
    public String printAsync(final String host, final int port, final String base64, final String job) {
        printing.execute(new Runnable() {
            @Override public void run() { answer(job, send(host, port, base64)); }
        });
        return Answers.OK;
    }

    /** Look for printers on this network. The answer carries their addresses. */
    @JavascriptInterface
    public String find(final String job) {
        printing.execute(new Runnable() {
            @Override public void run() { answer(job, look()); }
        });
        return Answers.OK;
    }

    void close() { printing.shutdown(); }

    private void answer(final String job, final String said) {
        web.post(new Runnable() {
            @Override public void run() {
                web.evaluateJavascript("window.__txPrinted && window.__txPrinted("
                        + JSONObject.quote(job) + "," + said + ")", null);
            }
        });
    }

    private String send(String host, int port, String base64) {
        try {
            byte[] job = Base64.decode(base64, Base64.DEFAULT);
            InetAddress there = inside(host);
            if (port < 1 || port > 65535) throw new Answers.Trouble("BAD_ADDRESS", "That port is not a port.");
            try (Socket socket = reach(there, port, CONNECT_MS)) {
                socket.setSoTimeout(1200);
                OutputStream out = socket.getOutputStream();
                out.write(job);
                out.flush();
                /* Say that is all, and wait for the printer to say the same.
                   Closing at once makes some printers throw away what they
                   had not printed yet, and the end of the bill with it. */
                socket.shutdownOutput();
                try {
                    InputStream in = socket.getInputStream();
                    byte[] said = new byte[64];
                    while (in.read(said) >= 0) { /* a status byte, of no use here */ }
                } catch (java.io.IOException quiet) { /* most say nothing at all */ }
            }
            return Answers.OK;
        } catch (Answers.Trouble err) {
            return Answers.error(err.code, err.getMessage());
        } catch (Exception err) {
            return Answers.error("NOT_REACHED", String.valueOf(err.getMessage()));
        }
    }

    /** The address, if it is one inside a shop. */
    private static InetAddress inside(String host) throws Exception {
        String said = host == null ? "" : host.trim();
        if (!said.matches("\\d{1,3}(\\.\\d{1,3}){3}")) {
            throw new Answers.Trouble("BAD_ADDRESS", "Write the printer's IP address, like 192.168.1.50.");
        }
        for (String part : said.split("\\.")) {
            if (Integer.parseInt(part) > 255) {
                throw new Answers.Trouble("BAD_ADDRESS", "Write the printer's IP address, like 192.168.1.50.");
            }
        }
        InetAddress there = InetAddress.getByName(said);
        if (!there.isSiteLocalAddress() && !there.isLinkLocalAddress()) {
            throw new Answers.Trouble("BAD_ADDRESS", "That address is not on the shop's own network.");
        }
        return there;
    }

    /**
     * A connection, over the network the printer is actually on.
     *
     * A shop's printer often sits on a router with no internet. Android
     * then sends everything over mobile data, where there is no printer,
     * and the connection simply times out. So the network the address
     * belongs to is asked for by name first.
     */
    private Socket reach(InetAddress there, int port, int wait) throws Exception {
        Exception last = null;
        Network near = networkOf(there);
        if (near != null) {
            Socket socket = near.getSocketFactory().createSocket();
            try {
                socket.connect(new InetSocketAddress(there, port), wait);
                return socket;
            } catch (Exception err) {
                last = err;
                try { socket.close(); } catch (Exception ignored) { /* never opened */ }
            }
        }
        if (near == null || !(last instanceof java.net.SocketTimeoutException)) {
            /* Also the way to a printer joined to this phone's own hotspot. */
            Socket socket = new Socket();
            try {
                socket.connect(new InetSocketAddress(there, port), wait);
                return socket;
            } catch (Exception err) {
                last = err;
                try { socket.close(); } catch (Exception ignored) { /* never opened */ }
            }
        }
        throw last;
    }

    @SuppressWarnings("deprecation")
    private Network networkOf(InetAddress there) {
        if (networks == null) return null;
        for (Network one : networks.getAllNetworks()) {
            LinkProperties link = networks.getLinkProperties(one);
            if (link == null) continue;
            for (LinkAddress mine : link.getLinkAddresses()) {
                if (mine.getAddress() instanceof Inet4Address
                        && sameNet(mine.getAddress().getAddress(), there.getAddress(), mine.getPrefixLength())) return one;
            }
        }
        return null;
    }

    static boolean sameNet(byte[] a, byte[] b, int bits) {
        if (a.length != 4 || b.length != 4 || bits < 8) return false;
        int x = number(a), y = number(b);
        int mask = bits >= 32 ? -1 : ~(-1 >>> bits);
        return (x & mask) == (y & mask);
    }

    private static int number(byte[] a) {
        return ((a[0] & 255) << 24) | ((a[1] & 255) << 16) | ((a[2] & 255) << 8) | (a[3] & 255);
    }

    /** Every machine nearby that answers where a printer would. */
    private String look() {
        try {
            Set<String> streets = new LinkedHashSet<>();
            Set<String> mine = new LinkedHashSet<>();
            for (NetworkInterface face : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                String name = String.valueOf(face.getName());
                /* The phone company's network and a VPN are nobody's shop. */
                if (!face.isUp() || face.isLoopback()
                        || name.matches("(v4-)?(rmnet|ccmni|pdp|ppp|tun|clat|wwan|seth).*")) continue;
                for (InterfaceAddress at : face.getInterfaceAddresses()) {
                    InetAddress here = at.getAddress();
                    if (!(here instanceof Inet4Address) || !here.isSiteLocalAddress()) continue;
                    String said = here.getHostAddress();
                    mine.add(said);
                    streets.add(said.substring(0, said.lastIndexOf('.') + 1));
                }
            }
            if (streets.isEmpty()) {
                return Answers.error("NO_WIFI", "Join the Wi-Fi the printer is on first.");
            }
            final List<String> found = Collections.synchronizedList(new ArrayList<String>());
            ExecutorService many = Executors.newFixedThreadPool(LOOKING_AT_ONCE);
            for (String street : streets) {
                for (int i = 1; i < 255; i++) {
                    final String host = street + i;
                    if (mine.contains(host)) continue;
                    many.execute(new Runnable() {
                        @Override public void run() {
                            try (Socket socket = reach(InetAddress.getByName(host), PORT, LOOK_MS)) {
                                found.add(host + ":" + PORT);
                            } catch (Exception nobody) { /* no printer at this door */ }
                        }
                    });
                }
            }
            many.shutdown();
            many.awaitTermination(20, TimeUnit.SECONDS);
            many.shutdownNow();
            JSONObject out = new JSONObject();
            out.put("ok", true);
            out.put("printers", new JSONArray(new ArrayList<>(found)));
            return out.toString();
        } catch (Exception err) {
            return Answers.error("FAILED", String.valueOf(err.getMessage()));
        }
    }
}

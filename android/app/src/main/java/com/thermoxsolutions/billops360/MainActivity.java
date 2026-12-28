package com.thermoxsolutions.billops360;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.DownloadListener;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

/**
 * TX360 on Android.
 *
 * The shop is the web application, loaded from where it already lives.
 * It is not copied in here, and that is the point: a change pushed to the
 * web is in every till and every phone the next time they are opened,
 * with no new build to make and no two versions to keep in step. The
 * shopkeeper signs into the same account and sees the same bills.
 *
 * What this app adds is what a page cannot do: talk to a Bluetooth Classic
 * printer (BtBridge), to one on a USB cable (UsbBridge) and to one on the
 * shop's Wi-Fi (NetBridge).
 */
public class MainActivity extends Activity {

    /** Where the shop lives. */
    private static final String HOME = "https://tx360.thermoxsolutions.in/";

    /** Where it lived before. A phone that has been used there still holds
        its sign-in, its printers and perhaps a bill not yet sent under that
        address, and no other page may read them. So the first time after the
        update it opens there once; the page sends what is waiting, takes the
        rest along and goes to the new address by itself. */
    private static final String BEFORE = "https://thermoxsolutions.github.io/billops360-web/";
    private static final String KEPT = "tx360";
    private static final String MOVED = "moved";

    private WebView web;
    private UsbBridge usb;
    private NetBridge net;

    /* The page is waiting for a picture, and where the camera was told to
       put one. */
    private static final int PICK = 7;
    private ValueCallback<Uri[]> waiting;
    private Uri photo;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        web = new WebView(this);
        setContentView(web);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        /* The till keeps its session, its settings and its offline queue in
           browser storage. Without these the shop would be signed out every
           time the app was closed, and anything taken offline would be lost. */
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        /* A receipt is laid out in millimetres and must not be reflowed. */
        settings.setUseWideViewPort(false);
        settings.setLoadWithOverviewMode(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        /* The printer bridge. The name is what the web side looks for to
           know it is running in here rather than in a browser. */
        web.addJavascriptInterface(new BtBridge(web), "BillOpsBT");
        web.addJavascriptInterface(new AppBridge(this, web), "TX360App");
        usb = new UsbBridge(this, web);
        web.addJavascriptInterface(usb, "TX360Usb");
        net = new NetBridge(this, web);
        web.addJavascriptInterface(net, "TX360Net");

        /* What a scanner types goes to whatever holds the focus, so the
           shop holds it from the start and not from the first tap. */
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        web.requestFocus();

        /* The shop stays in this window. A phone number, a WhatsApp chat,
           a UPI payment and anybody else's website open in the app that is
           for them - in here they were an error page over the till. */
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return leaves(request.getUrl(), request.isForMainFrame());
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                if (url != null && url.startsWith(HOME)) {
                    getSharedPreferences(KEPT, MODE_PRIVATE).edit().putBoolean(MOVED, true).apply();
                }
            }
        });

        web.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String agent, String disposition,
                                        String mime, long length) {
                if (url.startsWith("http")) openElsewhere(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                /* The camera, for scanning a barcode at the counter. The
                   shopkeeper has already allowed it for the app itself; being
                   asked a second time for the same camera helps nobody. */
                runOnUiThread(() -> request.grant(request.getResources()));
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> answer,
                                             FileChooserParams wants) {
                /* A photograph of an item. Without this the button for it
                   did nothing in here. */
                if (waiting != null) waiting.onReceiveValue(null);
                waiting = answer;
                try {
                    startActivityForResult(chooser(wants), PICK);
                    return true;
                } catch (ActivityNotFoundException err) {
                    waiting = null;
                    return false;
                }
            }
        });

        askForBluetooth();
        web.loadUrl(usedBefore() ? BEFORE : HOME);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.requestFocus();
    }

    @Override
    protected void onDestroy() {
        if (usb != null) usb.close();
        if (net != null) net.close();
        super.onDestroy();
    }

    /** Whether this phone had the app before the move and has not moved yet. */
    private boolean usedBefore() {
        if (getSharedPreferences(KEPT, MODE_PRIVATE).getBoolean(MOVED, false)) return false;
        try {
            android.content.pm.PackageInfo us = getPackageManager().getPackageInfo(getPackageName(), 0);
            return us.lastUpdateTime > us.firstInstallTime;
        } catch (Exception err) {
            return false;
        }
    }

    /** Whether an address belongs to some other app, and if so, opens it there. */
    private boolean leaves(Uri uri, boolean wholePage) {
        String scheme = String.valueOf(uri.getScheme()).toLowerCase();
        if (scheme.equals("http") || scheme.equals("https")) {
            String host = String.valueOf(uri.getHost()).toLowerCase();
            /* The payment page is part of the shop, and so are its frames. */
            if (!wholePage || host.equals(Uri.parse(HOME).getHost())
                    || host.equals(Uri.parse(BEFORE).getHost())
                    || host.equals("razorpay.com") || host.endsWith(".razorpay.com")) return false;
            openElsewhere(new Intent(Intent.ACTION_VIEW, uri));
            return true;
        }
        if (scheme.equals("about") || scheme.equals("blob") || scheme.equals("data")
                || scheme.equals("javascript")) return false;
        try {
            Intent to = scheme.equals("intent")
                    ? Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME)
                    : new Intent(Intent.ACTION_VIEW, uri);
            /* A page may ask for an app that offers itself to pages, and
               may not name a private part of one. */
            to.addCategory(Intent.CATEGORY_BROWSABLE);
            to.setComponent(null);
            to.setSelector(null);
            openElsewhere(to);
        } catch (Exception err) {
            android.widget.Toast.makeText(this, "That link does not work here.",
                    android.widget.Toast.LENGTH_LONG).show();
        }
        return true;
    }

    private void openElsewhere(Intent to) {
        try {
            to.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(to);
        } catch (ActivityNotFoundException err) {
            android.widget.Toast.makeText(this, "No app on this phone can open that.",
                    android.widget.Toast.LENGTH_LONG).show();
        }
    }

    /** The gallery, with the camera beside it. */
    private Intent chooser(WebChromeClient.FileChooserParams wants) {
        Intent files = wants.createIntent();
        Intent both = Intent.createChooser(files, null);
        photo = null;
        boolean pictures = false;
        for (String type : wants.getAcceptTypes()) {
            if (type != null && type.startsWith("image")) pictures = true;
        }
        if (pictures && checkSelfPermission(Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED) {
            File dir = new File(getCacheDir(), FileShare.FOLDER);
            dir.mkdirs();
            photo = FileShare.uriFor(new File(dir, "photo-" + System.currentTimeMillis() + ".jpg"));
            Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            camera.putExtra(MediaStore.EXTRA_OUTPUT, photo);
            camera.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            camera.setClipData(android.content.ClipData.newRawUri("photo", photo));
            both.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { camera });
        }
        return both;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK || waiting == null) return;
        Uri[] picked = null;
        if (result == RESULT_OK) {
            picked = WebChromeClient.FileChooserParams.parseResult(result, data);
            if ((picked == null || picked.length == 0) && photo != null) picked = new Uri[] { photo };
        }
        waiting.onReceiveValue(picked);
        waiting = null;
        photo = null;
    }

    /**
     * Android will not hand out a paired printer's address, or let a
     * connection be opened to it, without this. Which permission it is
     * depends on the version: from Android 12 it is a Bluetooth permission
     * of its own; before that it sits under location, which is confusing
     * but is how it was.
     */
    private void askForBluetooth() {
        List<String> wanted = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            wanted.add(Manifest.permission.BLUETOOTH_CONNECT);
            wanted.add(Manifest.permission.BLUETOOTH_SCAN);
        } else {
            wanted.add(Manifest.permission.ACCESS_FINE_LOCATION);
        }
        /* Declared from the first version and never asked for, so scanning a
           barcode in the app was refused by Android without a word. */
        wanted.add(Manifest.permission.CAMERA);

        List<String> missing = new ArrayList<>();
        for (String one : wanted) {
            if (checkSelfPermission(one) != PackageManager.PERMISSION_GRANTED) missing.add(one);
        }
        if (!missing.isEmpty()) {
            requestPermissions(missing.toArray(new String[0]), 1);
        }
    }

    /**
     * Back goes back through the shop's own screens.
     *
     * Without this, back from the bill screen closes the application
     * altogether - with a half-made bill on it.
     */
    @Override
    public boolean onKeyDown(int code, KeyEvent event) {
        if (code == KeyEvent.KEYCODE_BACK && web != null && web.canGoBack()) {
            web.goBack();
            return true;
        }
        return super.onKeyDown(code, event);
    }
}

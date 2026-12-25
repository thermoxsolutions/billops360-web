package com.thermoxsolutions.billops360;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.util.ArrayList;
import java.util.List;

/**
 * BillOps360 on Android.
 *
 * The shop is the web application, loaded from where it already lives.
 * It is not copied in here, and that is the point: a change pushed to the
 * web is in every till and every phone the next time they are opened,
 * with no new build to make and no two versions to keep in step. The
 * shopkeeper signs into the same account and sees the same bills.
 *
 * What this app adds is the one thing a browser cannot do: talk to a
 * Bluetooth Classic printer. See BtBridge.
 */
public class MainActivity extends Activity {

    /** Where the shop lives. */
    private static final String HOME = "https://thermoxsolutions.github.io/billops360-web/";

    private WebView web;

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
        web.addJavascriptInterface(new BtBridge(), "BillOpsBT");

        /* Everything stays in this window; nothing opens a browser. */
        web.setWebViewClient(new WebViewClient());

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                /* The camera, for scanning a barcode at the counter. The
                   shopkeeper has already allowed it for the app itself; being
                   asked a second time for the same camera helps nobody. */
                runOnUiThread(() -> request.grant(request.getResources()));
            }
        });

        askForBluetooth();
        web.loadUrl(HOME);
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

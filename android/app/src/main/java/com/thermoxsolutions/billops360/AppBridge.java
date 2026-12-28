package com.thermoxsolutions.billops360;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * The things a page can do in Chrome and cannot do in here.
 *
 * Inside an app, a web page has no print dialog, no downloads and no share
 * sheet: window.print() does nothing at all, a file it makes goes nowhere,
 * and nothing says so. A shift handover could not be printed and a report
 * could not be saved or sent, with no error to explain either. Each of
 * those is handed to Android here instead.
 */
public class AppBridge {

    private final Activity activity;
    private final WebView web;

    AppBridge(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    @JavascriptInterface
    public String version() {
        return "{\"ok\":true,\"app\":2}";
    }

    /** The page as it stands, to whatever printers Android knows, or a PDF. */
    @JavascriptInterface
    public void printPage(final String title) {
        activity.runOnUiThread(new Runnable() {
            @Override public void run() {
                PrintManager printer = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                String name = title == null || title.isEmpty() ? "TX360" : title;
                printer.print(name, web.createPrintDocumentAdapter(name),
                              new PrintAttributes.Builder().build());
            }
        });
    }

    /** Which WhatsApp this phone has: "whatsapp", "business", both or neither. */
    @JavascriptInterface
    public String whatsapps() {
        return "{\"ok\":true,\"whatsapp\":" + has("com.whatsapp")
             + ",\"business\":" + has("com.whatsapp.w4b") + "}";
    }

    private boolean has(String pkg) {
        try {
            activity.getPackageManager().getPackageInfo(pkg, 0);
            return true;
        } catch (Exception err) {
            return false;
        }
    }

    /**
     * Hand a file on: straight to one person's chat, or to the share sheet.
     *
     * @param app   "whatsapp", "business", or empty for the share sheet
     * @param phone the number with its country code, digits only, or empty
     */
    @JavascriptInterface
    public String shareFile(String name, String mime, String base64, String text,
                            String app, String phone) {
        try {
            File file = keep(name, base64);
            Uri uri = FileShare.uriFor(file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            if (text != null && !text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(android.content.ClipData.newRawUri(file.getName(), uri));

            String pkg = "business".equals(app) ? "com.whatsapp.w4b"
                       : "whatsapp".equals(app) ? "com.whatsapp" : "";
            if (!pkg.isEmpty()) {
                send.setPackage(pkg);
                String digits = phone == null ? "" : phone.replaceAll("\\D", "");
                /* Opens that person's chat with the file already in it. */
                if (!digits.isEmpty()) send.putExtra("jid", digits + "@s.whatsapp.net");
                activity.startActivity(send);
            } else {
                activity.startActivity(Intent.createChooser(send, name));
            }
            return "{\"ok\":true}";
        } catch (ActivityNotFoundException err) {
            return error("WhatsApp is not on this phone.");
        } catch (Exception err) {
            return error(String.valueOf(err.getMessage()));
        }
    }

    /** Save a file where the phone keeps its downloads. */
    @JavascriptInterface
    public String saveFile(String name, String mime, String base64) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues row = new ContentValues();
                row.put(MediaStore.MediaColumns.DISPLAY_NAME, safe(name));
                row.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                row.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                ContentResolver files = activity.getContentResolver();
                Uri at = files.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, row);
                if (at == null) return error("The phone would not make the file.");
                try (OutputStream out = files.openOutputStream(at)) {
                    out.write(Base64.decode(base64, Base64.DEFAULT));
                }
                return "{\"ok\":true,\"where\":\"downloads\"}";
            }
            /* Before Android 10 writing to Downloads needs a permission of
               its own. The share sheet offers Files and Drive, which do. */
            return shareFile(name, mime, base64, "", "", "");
        } catch (Exception err) {
            return error(String.valueOf(err.getMessage()));
        }
    }

    private File keep(String name, String base64) throws Exception {
        File dir = new File(activity.getCacheDir(), FileShare.FOLDER);
        dir.mkdirs();
        /* Yesterday's shared reports are not worth the room they take. */
        File[] old = dir.listFiles();
        if (old != null) {
            for (File f : old) {
                if (System.currentTimeMillis() - f.lastModified() > 24L * 3600 * 1000) f.delete();
            }
        }
        File file = new File(dir, safe(name));
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(Base64.decode(base64, Base64.DEFAULT));
        }
        return file;
    }

    private static String safe(String name) {
        String clean = name == null ? "" : name.replaceAll("[^A-Za-z0-9._ -]", "_").trim();
        return clean.isEmpty() ? "file" : clean;
    }

    private static String error(String message) {
        try {
            JSONObject out = new JSONObject();
            out.put("ok", false);
            out.put("message", message);
            return out.toString();
        } catch (Exception err) {
            return "{\"ok\":false,\"message\":\"It did not work.\"}";
        }
    }
}

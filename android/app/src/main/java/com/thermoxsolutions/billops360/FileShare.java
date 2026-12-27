package com.thermoxsolutions.billops360;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Lends one file at a time to another app.
 *
 * Android does not let an app hand over a path; it has to hand over an
 * address the other app can open, and only for as long as it was granted.
 * This serves one folder in the cache and nothing else on the phone: the
 * name is reduced to its last part, so no address can climb out of it.
 */
public class FileShare extends ContentProvider {

    static final String AUTHORITY = "com.thermoxsolutions.billops360.files";
    static final String FOLDER = "shared";

    static Uri uriFor(File file) {
        return new Uri.Builder().scheme("content").authority(AUTHORITY)
                .appendPath(file.getName()).build();
    }

    private File fileFor(Uri uri) {
        String name = new File(String.valueOf(uri.getLastPathSegment())).getName();
        return new File(new File(getContext().getCacheDir(), FOLDER), name);
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        /* The camera is lent an empty file to put a photograph in. */
        int how = mode != null && mode.contains("w")
                ? ParcelFileDescriptor.MODE_READ_WRITE | ParcelFileDescriptor.MODE_CREATE
                  | ParcelFileDescriptor.MODE_TRUNCATE
                : ParcelFileDescriptor.MODE_READ_ONLY;
        return ParcelFileDescriptor.open(fileFor(uri), how);
    }

    @Override
    public Cursor query(Uri uri, String[] want, String where, String[] args, String order) {
        File file = fileFor(uri);
        String[] cols = want == null
                ? new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE } : want;
        MatrixCursor out = new MatrixCursor(cols, 1);
        Object[] row = new Object[cols.length];
        for (int i = 0; i < cols.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) row[i] = file.getName();
            else if (OpenableColumns.SIZE.equals(cols[i])) row[i] = file.length();
        }
        out.addRow(row);
        return out;
    }

    @Override
    public String getType(Uri uri) {
        String name = String.valueOf(uri.getLastPathSegment());
        String ext = name.substring(name.lastIndexOf('.') + 1).toLowerCase();
        String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        return mime == null ? "application/octet-stream" : mime;
    }

    @Override public boolean onCreate() { return true; }
    @Override public Uri insert(Uri uri, ContentValues values) { return null; }
    @Override public int delete(Uri uri, String where, String[] args) { return 0; }
    @Override public int update(Uri uri, ContentValues v, String where, String[] args) { return 0; }
}

package com.thermoxsolutions.installprobe;

import android.app.Activity;
import android.os.Bundle;
import android.widget.TextView;

/** Says one thing, so that opening it proves it really installed. */
public class ProbeActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        TextView t = new TextView(this);
        t.setText("It installed.\n\nThis phone accepts our signing key.\nThe fault is in BillOps360 itself.");
        t.setPadding(60, 160, 60, 60);
        t.setTextSize(20);
        setContentView(t);
    }
}

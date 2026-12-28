package com.thermoxsolutions.billops360;

import org.json.JSONObject;

/** What a bridge says back to the page: that it went, or why it did not. */
final class Answers {

    static final String OK = "{\"ok\":true}";

    private Answers() { }

    /** What went wrong, in a word the page can choose its sentence by. */
    static final class Trouble extends Exception {
        final String code;
        Trouble(String code, String message) { super(message); this.code = code; }
    }

    static String error(String code, String message) {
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

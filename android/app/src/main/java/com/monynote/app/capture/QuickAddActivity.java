package com.monynote.app.capture;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.GridLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Quick add — a small pop-up over whatever you are doing (the app itself stays closed):
 * amount → category → optional note → Save. Opened from the Quick Settings tile, the "Quick add" widget,
 * a long-press on the app icon, or the phone's back-tap gesture pointed at that shortcut.
 * The entry is kept on the phone and added to Money Note the next time the app opens.
 */
public class QuickAddActivity extends Activity {
    public static final String EXTRA_TYPE = "type";

    private String type = "expense";
    private long categoryId = -1;
    /** category chosen on the favourites widget */
    private long preselect = -1;
    private String categoryName = "";
    private EditText amount;
    private EditText note;
    private GridLayout grid;
    private TextView title;
    private Button expenseBtn, incomeBtn;
    private final int bg = 0xFF1C1C1E, card = 0xFF2C2C2E, text = 0xFFFFFFFF, dim = 0x99EBEBF5;

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private GradientDrawable round(int color, int radius) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(radius));
        return g;
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        // opens over the lock screen (from the Quick add bar or a tile); it only shows category names, never balances
        if (android.os.Build.VERSION.SDK_INT >= 27) setShowWhenLocked(true);
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        String t = getIntent().getStringExtra(EXTRA_TYPE);
        if ("income".equals(t)) type = "income";
        preselect = getIntent().getLongExtra("categoryId", -1);
        getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        getWindow().setGravity(Gravity.BOTTOM);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE | WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        setFinishOnTouchOutside(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(18), dp(16), dp(18), dp(18));
        root.setBackground(round(bg, 26));

        // header: title + Expense / Income
        LinearLayout head = new LinearLayout(this);
        head.setGravity(Gravity.CENTER_VERTICAL);
        title = new TextView(this);
        title.setTextColor(text);
        title.setTextSize(19);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        head.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        expenseBtn = pill("Expense", v -> setType("expense"));
        incomeBtn = pill("Income", v -> setType("income"));
        head.addView(expenseBtn);
        head.addView(incomeBtn);
        root.addView(head);

        // amount
        TextView q1 = label("How much?");
        root.addView(q1);
        amount = new EditText(this);
        amount.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        amount.setTextSize(30);
        amount.setTypeface(Typeface.DEFAULT_BOLD);
        amount.setTextColor(text);
        amount.setHintTextColor(0x55FFFFFF);
        amount.setHint(currency() + " 0");
        amount.setBackground(round(card, 16));
        amount.setPadding(dp(16), dp(10), dp(16), dp(10));
        amount.setImeOptions(EditorInfo.IME_ACTION_NEXT);
        root.addView(amount, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // category
        root.addView(label("Which category?"));
        ScrollView sv = new ScrollView(this);
        grid = new GridLayout(this);
        grid.setColumnCount(4);
        sv.addView(grid);
        root.addView(sv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(150)));

        // note (optional)
        root.addView(label("Note (optional)"));
        note = new EditText(this);
        note.setSingleLine(true);
        note.setTextColor(text);
        note.setHintTextColor(0x55FFFFFF);
        note.setHint("e.g. Lunch with Ali");
        note.setBackground(round(card, 14));
        note.setPadding(dp(14), dp(10), dp(14), dp(10));
        note.setImeOptions(EditorInfo.IME_ACTION_DONE);
        note.setOnEditorActionListener((v, id, e) -> {
            save();
            return true;
        });
        root.addView(note, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        Button save = new Button(this);
        save.setText("Save");
        save.setAllCaps(false);
        save.setTextSize(17);
        save.setTextColor(Color.WHITE);
        save.setTypeface(Typeface.DEFAULT_BOLD);
        save.setBackground(round(0xFF0A84FF, 18));
        save.setOnClickListener(v -> save());
        LinearLayout.LayoutParams sp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52));
        sp.topMargin = dp(14);
        root.addView(save, sp);

        setContentView(root);
        setType(type);
        amount.requestFocus();
        amount.postDelayed(() -> {
            InputMethodManager im = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
            if (im != null) im.showSoftInput(amount, InputMethodManager.SHOW_IMPLICIT);
        }, 200);
    }

    private TextView label(String s) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(dim);
        t.setTextSize(13);
        t.setPadding(dp(4), dp(14), 0, dp(6));
        return t;
    }

    private Button pill(String s, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(13);
        b.setMinWidth(0);
        b.setMinimumWidth(0);
        b.setMinHeight(0);
        b.setMinimumHeight(0);
        b.setPadding(dp(12), dp(6), dp(12), dp(6));
        b.setOnClickListener(l);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(34));
        p.leftMargin = dp(6);
        b.setLayoutParams(p);
        return b;
    }

    private String currency() {
        String c = CaptureStore.config(this).optString("currency");
        return c.isEmpty() ? "" : c;
    }

    private void setType(String t) {
        type = t;
        categoryId = -1;
        categoryName = "";
        boolean exp = "expense".equals(t);
        title.setText(exp ? "💸 Add expense" : "💰 Add income");
        expenseBtn.setBackground(round(exp ? 0xFFFF453A : card, 17));
        expenseBtn.setTextColor(exp ? Color.WHITE : dim);
        incomeBtn.setBackground(round(!exp ? 0xFF30D158 : card, 17));
        incomeBtn.setTextColor(!exp ? Color.WHITE : dim);
        fillCategories();
    }

    private void fillCategories() {
        grid.removeAllViews();
        JSONObject cats = CaptureStore.config(this).optJSONObject("categories");
        JSONArray list = cats != null ? cats.optJSONArray(type) : null;
        if (list == null || list.length() == 0) {
            TextView t = label("Open Money Note once to load your categories.");
            grid.addView(t);
            return;
        }
        int w = (getResources().getDisplayMetrics().widthPixels - dp(36)) / 4;
        for (int i = 0; i < list.length(); i++) {
            JSONObject c = list.optJSONObject(i);
            if (c == null) continue;
            Button b = new Button(this);
            b.setAllCaps(false);
            b.setText(c.optString("emoji") + "\n" + c.optString("name"));
            b.setTextSize(11.5f);
            b.setTextColor(text);
            b.setMaxLines(2);
            b.setPadding(dp(2), dp(6), dp(2), dp(6));
            b.setBackground(round(card, 14));
            final long id = c.optLong("id");
            final String name = c.optString("emoji") + " " + c.optString("name");
            if (id == preselect) {
                categoryId = id;
                categoryName = name;
                b.setBackground(round("expense".equals(type) ? 0xFF7A2A26 : 0xFF1F5C30, 14));
            }
            b.setOnClickListener(v -> {
                categoryId = id;
                categoryName = name;
                for (int k = 0; k < grid.getChildCount(); k++) grid.getChildAt(k).setBackground(round(card, 14));
                v.setBackground(round("expense".equals(type) ? 0xFF7A2A26 : 0xFF1F5C30, 14));
                note.requestFocus();
            });
            GridLayout.LayoutParams p = new GridLayout.LayoutParams();
            p.width = w - dp(6);
            p.height = dp(64);
            p.setMargins(dp(3), dp(3), dp(3), dp(3));
            grid.addView(b, p);
        }
    }

    private void save() {
        double a;
        try {
            a = Double.parseDouble(amount.getText().toString().replace(",", "."));
        } catch (Exception e) {
            a = 0;
        }
        if (!(a > 0) || a > 1e9) {
            amount.setError("Enter the amount");
            amount.requestFocus();
            return;
        }
        if (categoryId < 0) {
            Toast.makeText(this, "Pick a category", Toast.LENGTH_SHORT).show();
            return;
        }
        try {
            JSONObject e = new JSONObject();
            e.put("type", type);
            e.put("amount", a);
            e.put("categoryId", categoryId);
            String n = note.getText().toString().trim();
            if (!n.isEmpty()) e.put("note", n.length() > 120 ? n.substring(0, 120) : n);
            e.put("at", System.currentTimeMillis());
            CaptureStore.addQuick(this, e);
        } catch (Exception ignored) {}
        String amt = (currency().isEmpty() ? "" : currency() + " ") + (a % 1 == 0 ? String.valueOf((long) a) : String.valueOf(a));
        Toast.makeText(this, "Saved " + amt + " · " + categoryName, Toast.LENGTH_SHORT).show();
        // a short "saved" buzz (no permission needed)
        getWindow().getDecorView().performHapticFeedback(android.os.Build.VERSION.SDK_INT >= 30 ? android.view.HapticFeedbackConstants.CONFIRM : android.view.HapticFeedbackConstants.LONG_PRESS);
        MonyCapturePlugin.emit(this);
        finish();
    }

    /** used by the tile, the widget and the app-icon shortcuts */
    public static Intent intent(Context c, String type) {
        return new Intent(c, QuickAddActivity.class).putExtra(EXTRA_TYPE, type).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
    }
}

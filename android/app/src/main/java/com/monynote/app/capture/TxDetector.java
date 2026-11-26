package com.monynote.app.capture;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Quick on-device check: does this notification look like a money movement? (the app re-parses it fully) */
public final class TxDetector {
    private TxDetector() {}

    public static final class Result {
        public double amount;
        public String currency = "";
        public String type = "expense";
        public String merchant = "";
    }

    private static final String CUR = "rs\\.?|inr|₹|aed|dhs?|usd|us\\$|\\$|sar|qar|kwd|bhd|omr|eur|€|gbp|£|aud|a\\$|cad|c\\$|nzd|sgd|myr|pkr|lkr|bdt|npr|egp|jod|try|zar|chf|jpy|¥|cny";
    private static final String NUM = "([0-9][0-9,]*(?:\\.[0-9]{1,2})?)";
    private static final Pattern AMOUNT_BEFORE = Pattern.compile("(?i)(" + CUR + ")\\s?" + NUM);
    private static final Pattern AMOUNT_AFTER = Pattern.compile("(?i)" + NUM + "\\s?(" + CUR + ")(?![a-z])");
    private static final Pattern TX_WORDS = Pattern.compile(
        "(?i)\\b(debited|credited|spent|paid|payment|purchase|purchased|withdrawn|withdrawal|received|deposited|txn|transaction|transferred|sent|charged|refund(ed)?|upi|pos|card ending|a/c|acct)\\b");
    private static final Pattern CREDIT = Pattern.compile("(?i)\\b(credited|received|deposited|refund(ed)?|cashback|salary|credit of)\\b");
    private static final Pattern SKIP = Pattern.compile("(?i)\\b(otp|one[- ]time (pass(word|code)?)|verification code|do not share|login code|is your code)\\b");
    /** offers and ads from payment apps ("Get ₹50 cashback on your next bill") */
    private static final Pattern PROMO = Pattern.compile("(?i)\\b(offer|cashback up to|get up to|win|reward points|coupon|% off|sale|limited time|scratch card|refer)\\b");
    private static final Pattern MERCHANT = Pattern.compile(
        "(?i)\\b(?:at|to|from|towards|@)\\s+([A-Za-z0-9&.'*_ -]{2,40}?)(?=\\s+(?:on|via|ref|avl|avbl|bal|using|with|card|a/c|for|is|has|dated)\\b|[.,;:\\n]|$)");

    public static Result detect(String text) {
        return detect(text, false);
    }

    /**
     * @param paymentApp the notification comes from a wallet / payment app (Google Wallet, Samsung Wallet, GPay,
     *                   PhonePe, Paytm, PayPal …): their "AED 45.00 · Visa ••1234" alerts need no extra words
     */
    public static Result detect(String text, boolean paymentApp) {
        if (text == null || text.length() < 4) return null;
        if (SKIP.matcher(text).find()) return null;
        if (!paymentApp && !TX_WORDS.matcher(text).find()) return null;
        if (paymentApp && PROMO.matcher(text).find() && !TX_WORDS.matcher(text).find()) return null;
        Result r = new Result();
        Matcher m = AMOUNT_BEFORE.matcher(text);
        if (m.find()) {
            r.currency = m.group(1);
            r.amount = num(m.group(2));
        } else {
            m = AMOUNT_AFTER.matcher(text);
            if (!m.find()) return null;
            r.amount = num(m.group(1));
            r.currency = m.group(2);
        }
        if (!(r.amount > 0)) return null;
        r.currency = label(r.currency);
        r.type = CREDIT.matcher(text).find() ? "income" : "expense";
        Matcher mm = MERCHANT.matcher(text);
        if (mm.find()) r.merchant = mm.group(1).trim();
        return r;
    }

    private static double num(String s) {
        try {
            return Double.parseDouble(s.replace(",", ""));
        } catch (Exception e) {
            return 0;
        }
    }

    private static String label(String c) {
        String x = c.toLowerCase(Locale.ROOT).replace(".", "");
        switch (x) {
            case "rs": case "₹": return "INR";
            case "dh": case "dhs": return "AED";
            case "$": case "us$": return "USD";
            case "€": return "EUR";
            case "£": return "GBP";
            case "a$": return "AUD";
            case "c$": return "CAD";
            case "¥": return "JPY";
            default: return c.toUpperCase(Locale.ROOT);
        }
    }

    /** same as the app's merchantKey(): lowercase letters and digits only */
    public static String key(String s) {
        if (s == null) return "";
        String k = s.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        return k.length() > 20 ? k.substring(0, 20) : k;
    }
}

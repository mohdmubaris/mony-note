package com.monynote.app.capture;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class TxDetectorTest {
    @Test
    public void indianBankSms() {
        TxDetector.Result r = TxDetector.detect("Rs.1,250.00 debited from A/c XX1234 on 26-11-26 to AMAZON PAY. Avl Bal Rs.10,000");
        assertNotNull(r);
        assertEquals(1250.0, r.amount, 0.001);
        assertEquals("INR", r.currency);
        assertEquals("expense", r.type);
        assertEquals("AMAZON PAY", r.merchant);
    }

    @Test
    public void uaeCardPurchase() {
        TxDetector.Result r = TxDetector.detect("Purchase of AED 45.50 with Card ending 1234 at CARREFOUR. Avl Bal AED 2,310.20");
        assertNotNull(r);
        assertEquals(45.5, r.amount, 0.001);
        assertEquals("AED", r.currency);
        assertEquals("CARREFOUR", r.merchant);
    }

    @Test
    public void salaryCredit() {
        TxDetector.Result r = TxDetector.detect("Your a/c XX9876 is credited with INR 52,000.00 on 01-Nov. Salary");
        assertNotNull(r);
        assertEquals("income", r.type);
        assertEquals(52000.0, r.amount, 0.001);
    }

    @Test
    public void amountAfterCurrency() {
        TxDetector.Result r = TxDetector.detect("You paid 300 AED to Talabat via Apple Pay");
        assertNotNull(r);
        assertEquals(300.0, r.amount, 0.001);
        assertEquals("AED", r.currency);
    }

    @Test
    public void ignoresOtpAndChat() {
        assertNull(TxDetector.detect("123456 is your OTP for a transaction of Rs 500. Do not share it."));
        assertNull(TxDetector.detect("Hey, are we still meeting at 5?"));
        assertNull(TxDetector.detect("50% off this weekend only!"));
    }

    @Test
    public void walletTapToPay() {
        // Google Wallet / Samsung Wallet: no "paid" word, shop in the title
        assertNull(TxDetector.detect("AED 45.00 with Visa ••1234"));
        TxDetector.Result r = TxDetector.detect("AED 45.00 with Visa ••1234", true);
        assertNotNull(r);
        assertEquals(45.0, r.amount, 0.001);
    }

    @Test
    public void paymentAppAdsAreIgnored() {
        assertNull(TxDetector.detect("Get cashback up to ₹100 on your next recharge!", true));
    }

    @Test
    public void keyMatchesTheApp() {
        assertEquals("amazonpay", TxDetector.key("AMAZON PAY"));
    }
}

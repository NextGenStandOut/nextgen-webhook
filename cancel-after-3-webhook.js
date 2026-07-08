/**
 * NextGen STANDOUT — Auto-cancel "Pay in 3" subscriptions after 3 charges
 * ------------------------------------------------------------------------
 * WHAT THIS DOES
 * Stripe's no-code Payment Link / Product screens can't limit a recurring
 * price to a fixed number of billing cycles. This webhook does it for you:
 * the moment a customer subscribes via your "Pay in 3" Payment Link, it
 * schedules that subscription to cancel automatically right after the
 * 3rd payment — so nobody is ever charged a 4th time.
 *
 * SETUP (you'll need to do this once)
 * 1. npm init -y && npm install express stripe
 * 2. Deploy this file somewhere it can run 24/7 and receive HTTPS requests
 *    (Render, Railway, Vercel serverless function, Fly.io, or your own
 *    server all work — ask me for step-by-step help with whichever you pick).
 * 3. In the Stripe Dashboard: Developers > Webhooks > Add endpoint.
 *    - Endpoint URL: https://<your-deployed-url>/webhook
 *    - Events to send: customer.subscription.created
 * 4. Copy the "Signing secret" Stripe gives you into STRIPE_WEBHOOK_SECRET below.
 * 5. Copy your Stripe SECRET key (starts sk_live_ or sk_test_) into
 *    STRIPE_SECRET_KEY below. NEVER share this key or paste it into chat —
 *    keep it only in your deployment environment's settings.
 * 6. Replace PAY_IN_3_PRICE_ID with the actual Price ID of your "Pay in 3"
 *    product (find it on the Product page in the Dashboard — starts price_).
 * 7. Set NUMBER_OF_CYCLES and BILLING_INTERVAL_MONTHS to match your price
 *    (defaults below match: 3 monthly payments).
 *
 * This only touches subscriptions using PAY_IN_3_PRICE_ID — your
 * "Pay in Full" one-off product is completely unaffected.
 */

const express = require('express');
const Stripe = require('stripe');

// --- CONFIGURE THESE ---
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY; // set in your host's env vars, not here
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET; // set in your host's env vars, not here
const PAY_IN_3_PRICE_ID = 'price_REPLACE_WITH_YOUR_PAY_IN_3_PRICE_ID';
const NUMBER_OF_CYCLES = 3;
const BILLING_INTERVAL_MONTHS = 1; // matches "every 1 months" in your price
// ------------------------

const stripe = Stripe(STRIPE_SECRET_KEY);
const app = express();

// Stripe requires the raw body to verify webhook signatures
app.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'customer.subscription.created') {
    const subscription = event.data.object;

    const isPayIn3 = subscription.items.data.some(
      (item) => item.price.id === PAY_IN_3_PRICE_ID
    );

    if (isPayIn3) {
      const startDate = new Date(subscription.start_date * 1000);
      const cancelDate = new Date(startDate);
      cancelDate.setMonth(cancelDate.getMonth() + NUMBER_OF_CYCLES * BILLING_INTERVAL_MONTHS);
      const cancelAtUnix = Math.floor(cancelDate.getTime() / 1000);

      try {
        await stripe.subscriptions.update(subscription.id, {
          cancel_at: cancelAtUnix,
        });
        console.log(
          `Scheduled subscription ${subscription.id} to cancel at ${cancelDate.toISOString()} (after ${NUMBER_OF_CYCLES} payments).`
        );
      } catch (err) {
        console.error(`Failed to set cancel_at for ${subscription.id}:`, err.message);
      }
    }
  }

  res.json({ received: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Webhook listening on port ${PORT}`));

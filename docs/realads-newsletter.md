# Real Ads newsletter

The public session remains $297. Newsletter subscribers get a link to a $290 Stripe checkout, plus applicable tax. The discounted checkout's scheduling link is delivered in the transactional email after Stripe confirms payment. This uses the existing public Strategy Session calendar.

## Brevo setup

Create two lists, **LSI – Real Ads Newsletter** and **LSI – Real Ads Paid**. Start the workflow on addition to the newsletter list. Stop the offer workflow when the contact enters the paid list or books through the public calendar. Until a Cal.com-to-Brevo booking connection is in place, manually remove public bookings from the newsletter offer workflow in Brevo. Configure Brevo’s unsubscribe footer. Each email below has one offer link.

### Immediately · Your $7-off session link

If you run a paver or hardscape company, here’s the $7 I promised. Put it toward an energy drink on your next stop.

Cheap lead forms brought price shoppers. A landing page and the right Meta events helped us find more people who actually sat for an estimate. On the call, we’ll set up your campaign together in your ad account.

The session is $290 through this link. After payment, I’ll email you the calendar.

[Get the $290 session](https://buy.stripe.com/bJe14gghxbdL58KcTb4Vy0j)

— Cesar

### Day 2 · The $19 leads that looked good on paper

Glo Bright got leads for $19.08 each through a Facebook form. The landing-page leads cost more, but more of them sat for an estimate and more of those jobs closed.

When you review a campaign, count the estimates that actually happen. That tells you more about the work coming in than cost per lead alone.

[Get the $290 session](https://buy.stripe.com/bJe14gghxbdL58KcTb4Vy0j)

— Cesar

### Day 4 · $1,632 in ads, $30,000 in lighting work

One holiday lighting company spent $1,632.87 on a website funnel, got 34 leads, and reported $30,000 in revenue. They used the landing-page approach from day one.

Before you raise your budget, connect the leads to the jobs you sold. That’s how you find out which ad spend is worth repeating.

[Get the $290 session](https://buy.stripe.com/bJe14gghxbdL58KcTb4Vy0j)

— Cesar

### Day 7 · A quick follow-up on your $7 offer

One last note about the ad setup session. Bring your ad account login, your service area, and the kind of job you want more of. We’ll build the campaign together in your account.

Your newsletter rate is $290. You’ll get the calendar by email after payment.

[Get the $290 session](https://buy.stripe.com/bJe14gghxbdL58KcTb4Vy0j)

— Cesar

## Payment and launch

1. Use the $290 Payment Link above in all four Brevo emails. Tell subscribers to use their signup email at checkout so the paid-list exit applies to the same contact.
2. Configure the Stripe endpoint `https://localserviceinsider.com/api/realads/stripe-webhook` for `checkout.session.completed` and `checkout.session.async_payment_succeeded`. The checkout confirmation should tell customers to check their email for scheduling.
3. Configure the `REALADS_*` environment variables listed in `.env.example`. `REALADS_BOOKING_SENDER` is a verified Brevo sender address. Set `REALADS_PAID_CALENDAR_URL` to `https://cal.com/moramarkets/strategy-session`. Store the Stripe webhook signing secret only in Render.
4. Test signup, Brevo list enrollment, Meta `Lead`, signed payment fulfillment, the paid-list exit, and the booking email before setting `REALADS_NEWSLETTER_ENABLED=true`.

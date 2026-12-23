# CISSP beta promotions

Default closed. No campaign is seeded. The marketing site and staging database remain separate.

Apply db/beta/0002_promotions.sql only to the isolated beta database after the shared migrations and beta identity schema. Verify the CISSP certification slug is cissp. Only the approved staff service protected by Access and MFA should use this database as DB with BETA_PROMOTIONS_ADMIN=true. Keep staging disconnected.

Global Admin opens /admin/coupons. Creating FOUNDING100 starts the 45-day UTC window immediately. Review timing before confirmation. Enable BETA_REDEMPTION=open on the beta identity Worker only after launch approval. The account form prefills FOUNDING100. A signed-in learner confirms redemption. Other codes can be entered manually. No payment, renewal or Pro grant is created.

Pause or resume a single campaign in the console. Expire closes it permanently. Remove the redemption setting to halt all claims. Existing grants remain valid. Expansion to 100 changes coupon capacity only. The separate 25-account admission ceiling requires a reviewed change before wider intake. The report covers the most recent 100 campaigns and 100 claims. Full history remains in the database.

Before opening, test a real verified learner and MFA staff session in isolation, confirm Standard content availability, and check a second claim, expiry and paid-access conflicts. The identity Worker currently serves the account landing page. Connecting study routes and publishing the marketing offer remain separate launch tasks.

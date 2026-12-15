# Complete Step-by-Step Guide: Meta & Google Ads CRM Integration for SPH

---

## 1. Quick Answer: Do Individual Pages Need Separate Meta Verification?

**No.** Meta Business Verification is at the **Business Portfolio** level, not per Page.

- As long as your **main SPH Page**, all **individual branch Pages** (KPHB, Nallagandla, Chandanagar, Dilshuknagar, etc.), and your **Ad Accounts** are inside the **same verified SPH Business Portfolio**, **one Meta Business Verification covers all of them**.
- Each individual Page only needs to be:
  1. Listed inside your **SPH Business Portfolio** (`Accounts → Pages`).
  2. Given **Leads Access** for your CRM App & System User (`Integrations → Leads Access`).
  3. Subscribed to the `leadgen` webhook (our Admin CRM can subscribe all pages in 1 click).

---

## 2. Phase 1: Facebook Business Portfolio & Meta Developer Account (Click-by-Click)

### Step 1: Log in to Facebook Business Settings & Verify Assets
1. Open Chrome and go to **https://business.facebook.com/settings**.
2. Log in with the **Facebook account that is Full Admin** of your verified **SPH** Business Portfolio.
3. In the **top-left dropdown**, select your **verified SPH Business Portfolio**.
4. Check **Business Verification**:
   - Left sidebar → scroll down to **Business Info**.
   - Confirm **Business Verification Status** shows **Verified** ✓.
5. Check **All Pages are inside this Portfolio**:
   - Left sidebar → **Accounts → Pages**.
   - Confirm your **main SPH Page** AND all **individual branch Pages** appear here.
   - *If any individual page is missing:* click **Add → Add a Page** (if you own it) or **Request Access to a Page** (if owned by another account) and add it now.
6. Check **All Ad Accounts are inside this Portfolio**:
   - Left sidebar → **Accounts → Ad Accounts**.
   - Confirm your active Ad Account(s) are listed here.

---

### Step 2: Register Your Meta Developer Account
1. In the **same Chrome browser** (keep that Facebook Admin account logged in), open **https://developers.facebook.com**.
2. Top-right → click **Log In** (or **Get Started**).
3. If this is your first time opening Meta for Developers:
   - Click **Continue**.
   - Verify your **Phone Number** (SMS OTP) and **Email Address**.
   - Choose role **Developer** (or **Owner / Admin**) → click **Complete Registration**.

---

### Step 3: Create the `SPH Clinic CRM` Meta App
1. On **https://developers.facebook.com**, click **My Apps** (top-right) → click **Create App**.
2. **App Details:**
   - **App Name:** `SPH Clinic CRM`
   - **App Contact Email:** enter your admin email
   - Click **Next**.
3. **Use Cases:**
   - Scroll to the bottom and select **Other** → click **Next**.
4. **App Type:**
   - Select **Business** → click **Next**.
5. **Business Portfolio:**
   - Select your **verified SPH Business Portfolio** from the dropdown.
   - Click **Create App** (enter your Facebook password if prompted).
6. You will land on the **`SPH Clinic CRM`** App Dashboard.
   - Go to **App Settings → Basic**:
     - Copy and save **App ID** and **App Secret** (you will paste these into Admin CRM Settings).

---

## 3. Phase 2: Create Never-Expiring System User Token & Grant Leads Access

### Step 4: Create a System User in Meta Business Settings
1. Go back to **https://business.facebook.com/settings** (select your verified **SPH Business Portfolio**).
2. Left sidebar → **Users → System Users**.
3. Click **Add**:
   - **System User Name:** `SPH CRM Sync`
   - **System User Role:** **Admin**
   - Click **Create System User**.

### Step 5: Assign Pages, Ad Accounts, and App to the System User
1. Click on **`SPH CRM Sync`** in the System Users list.
2. Click **Assign Assets**:
   - **Pages:** Select **ALL** SPH Pages (main page + every individual branch page) → enable **Manage Page** / **Leads** → click **Save Changes**.
   - **Ad Accounts:** Select your **Ad Account(s)** → enable **Manage Campaigns / View Performance** → click **Save Changes**.
   - **Apps:** Select **`SPH Clinic CRM`** → enable **Manage App (Full Control)** → click **Save Changes**.

### Step 6: Generate the Never-Expiring Access Token
1. Still on **`SPH CRM Sync`**, click **Generate New Token**.
2. Select App: **`SPH Clinic CRM`** → click **Next**.
3. Token Expiration: select **Never** → click **Next**.
4. Check these exact permissions:
   - `leads_retrieval`
   - `pages_show_list`
   - `pages_read_engagement`
   - `pages_manage_metadata`
   - `ads_read`
5. Click **Generate Token**.
6. **Copy the token immediately** and save it safely (Meta only shows it once). You will paste this into **Admin Panel → CRM Settings**.

### Step 7: Enable Leads Access for Every Page
1. In **https://business.facebook.com/settings**, go to **Integrations → Leads Access** in the left sidebar.
2. Select each **Page** (main SPH page + each individual branch page) one by one:
   - Under **CRMs / Apps**, make sure **`SPH Clinic CRM`** is assigned.
   - Under **People / System Users**, make sure **`SPH CRM Sync`** is assigned.
   - *(If Meta shows "Customize access", ensure both are toggled ON.)*

---

## 4. Phase 3: Connect Meta Webhooks & Test Lead Capture

### Step 8: Set Up the Webhook in Meta App Dashboard
*(Do this after we deploy the Admin CRM Webhook endpoints to `apps.spiritualhomeoclinic.com`.)*

1. Open **https://developers.facebook.com** → **My Apps** → **`SPH Clinic CRM`**.
2. Left sidebar → **Add Products** → find **Webhooks** → click **Set Up**.
3. In the dropdown at the top, select **Page** → click **Subscribe to this object**.
4. Enter:
   - **Callback URL:** `https://apps.spiritualhomeoclinic.com/api/crm/webhooks/meta`
   - **Verify Token:** *(the Verify Token shown in your SPH Admin → CRM Settings)*
5. Click **Verify and Save**.
6. Scroll down the **Page** fields list, find **`leadgen`**, and click **Subscribe**.

### Step 9: Subscribe Your Pages & Test with Meta's Lead Testing Tool
1. In your **SPH Admin Panel → CRM Settings**, paste your **System User Token**, **App ID**, **App Secret**, and click **Sync & Subscribe All Pages** (this connects every branch Page automatically).
2. Open Meta's official Lead Ads Testing Tool:
   **https://developers.facebook.com/tools/lead-ads-testing**
3. Select a **Page** and **Form** (or click **Create Form** to make a dummy test form).
4. Click **Create Lead**.
5. Open **SPH Admin Panel → CRM & Leads** — the test lead will appear within 1–2 seconds with Name, Phone, Page Name, and Form Name!

### Step 10: Switch Meta App to Live Mode
1. In **https://developers.facebook.com** → **`SPH Clinic CRM`** → **App Settings → Basic**:
   - Add **Privacy Policy URL:** `https://apps.spiritualhomeoclinic.com` (or your clinic privacy policy URL).
   - Select **Category:** `Business and Pages` / `Health & Wellness`.
2. Toggle the top bar switch from **Development** to **Live**.
3. *(If Meta asks for App Review for `leads_retrieval` to work for Live Ads, submit the short screencast showing our SPH Admin CRM receiving a lead — Meta approves internal Business CRM apps quickly.)*

---

## 5. Phase 4: Google Ads Lead Forms Setup (Click-by-Click)

> [!TIP]
> **No Google Developer Account or Developer Token is needed** for Google Ads Lead Form Extensions. Google Ads sends leads directly via its built-in Webhook!

### Step 1: Open Your Google Ads Lead Form
1. Log in to **https://ads.google.com**.
2. Left menu → **Campaigns → Assets → Assets**.
3. Filter by **Lead form** (or open the campaign that uses a Lead Form).
4. Click the **Lead Form** you want to connect (or create a new one).

### Step 2: Add the SPH CRM Webhook
1. Scroll down inside the Lead Form editor to **Export leads from Google Ads**.
2. Click **Other data integration options** (Webhook).
3. Enter:
   - **Webhook URL:** `https://apps.spiritualhomeoclinic.com/api/crm/webhooks/google`
   - **Key:** *(copy the Google Webhook Key from SPH Admin → CRM Settings)*
4. Click **Send test data**.
5. Check **SPH Admin Panel → CRM & Leads** — a test Google lead will appear immediately!
6. Click **Save** on the Lead Form.

*Repeat Step 2 for any other Google Ads Lead Forms you run (each form can map automatically to a specific Branch based on Form ID / Campaign).*

---

## 6. Phase 5: How the SPH Admin CRM Workflow Works

Once we build the CRM module inside your Admin Panel:

1. **All Leads in One Place (`Admin → CRM Leads`):**
   - Live feed of **Facebook Leads**, **Instagram Leads**, and **Google Ads Leads**.
   - Shows **Name, Phone, Disease/Concern, Platform, Page/Campaign/Ad ID, Branch, Telecaller, Status** (`New`, `Contacted`, `Follow-up`, `Booked`, `Not Interested`).
2. **Auto-Routing by Page / Ad ID / Form ID:**
   - Example: Leads from *SPH KPHB Page* or *KPHB Ad ID* auto-tag as **KPHB Branch** and assign to a KPHB Telecaller.
3. **1-Click Book Appointment:**
   - Click **Book Appointment** on any lead → booking form opens pre-filled with **Name, Phone, Branch, Disease, and Source** (`Facebook` / `Instagram` / `Google`).
   - Submitting books the appointment directly into the clinic schedule and marks the lead **Booked ✓**.
4. **Ad ROI Tracking:**
   - Track **Total Leads → Appointments Booked → Completed Visits → Revenue (₹)** per Ad ID / Campaign!

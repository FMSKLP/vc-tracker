# VC Appointment Tracker — KK Sungai Besi

A web page to register virtual-consultation (VC) appointments, tick outcomes on the day, add follow-ups, and get the monthly return (Reten Bulanan) and a dashboard automatically.

- `index.html`: the page (host on GitHub Pages)
- `Code.gs`: Google Apps Script backend (lives inside the Google Sheet)

## 1. Google Sheet backend (about 10 minutes)

1. Create a new Google Sheet, e.g. **VC Tracker 2027**.
2. **Extensions → Apps Script**. Delete the sample code, paste all of `Code.gs`.
3. In `SETTINGS` at the top, change `DEFAULT_PIN` to your clinic PIN. Save.
4. Select the function **setup** → **Run** → approve permissions.
   This creates the **Appointments** tab (IC column stored as text, so leading zeros stay) and the **Reten 2026 / Reten 2027** tabs.
5. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   Copy the URL that ends in `/exec`.
6. After any code change: **Deploy → Manage deployments → ✎ → Version: New version → Deploy** (the URL stays the same).

To change the PIN later: **Project Settings → Script properties → PIN**.

## 2. GitHub Pages

1. Create a repo (e.g. `fmsklp/vc-tracker`) and upload `index.html`.
2. **Settings → Pages → Deploy from branch → main / root**.
3. Open the page, click **⚙ Tetapan**, paste the `/exec` URL and PIN. Each device/browser needs this once.

Until a URL is set, the page runs in **demo mode** with fake patients stored only in that browser.

## 3. Daily workflow

| Step | Tab |
|---|---|
| Register patient (IC → age/gender automatically; a repeat IC switches status to *Ulangan*) | ➕ Daftar Pesakit |
| On the day: tick **Berjaya / Tidak Berjaya / Cicir**, confirm platform and sub-skop | ✅ Temujanji Harian |
| Book the next VC (copies patient details, status *Ulangan*, default +4 weeks) | ➕ Susulan button |
| Send to PKD: copy, download CSV, or print | 📄 Reten Bulanan |
| Daily load, 7-day outlook, trend, skop mix | 📊 Dashboard |

## Reten definitions (same as the old Summary tab)

- **Pelanggan Berdaftar (Baru)**: appointments with Status = Baru in that month
- **Demografik, Diberi Janjitemu**: all appointments in that month (age calculated on the appointment date)
- **Konsultasi Berjaya** by platform; **Tidak Berjaya**; **Cicir**
- **Hadir mengikut skop**: Berjaya + Tidak Berjaya, by Skop / Sub-skop (sub-skop needed for Pesakit Luar and Kesihatan Ibu)

The Reten tab warns you about past appointments with no outcome, and attended patients with no sub-skop, before you send.

## Security note

The page is public, but patient data is only returned by the Apps Script when the right PIN is sent. A PIN is basic protection, not hospital-grade access control. Don't share the `/exec` URL and PIN outside the team, and change the PIN when staff leave.

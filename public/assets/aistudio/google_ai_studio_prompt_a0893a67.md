# Google AI Studio Prompt — College Mobile Phone IN & OUT Register

> **ഉപയോഗിക്കേണ്ട വിധം:** താഴെ നൽകിയിരിക്കുന്ന ഇംഗ്ലീഷ് പ്രോംപ്റ്റ് മുഴുവനായും കോപ്പി ചെയ്ത് **Google AI Studio**-യിൽ പേസ്റ്റ് ചെയ്യുക. (നിങ്ങളുടെ സ്വന്തം Firebase പ്രൊജക്റ്റ് ഉപയോഗിക്കുകയാണെങ്കിൽ, ആപ്പ് തയ്യാറായ ശേഷം Firebase Config മാത്രം അതിൽ ചേർത്താൽ മതിയാകും.)

---

```text
Build a complete, production-ready, mobile-first web application for a **College Mobile Phone IN & OUT Register** using **Firebase Firestore (Free Tier)** for real-time synchronization, styled with **Tailwind CSS**, and featuring bilingual **English + Malayalam** UI labels (using Google Fonts: Inter & Noto Sans Malayalam).

### 1. CORE ARCHITECTURE & PORTALS
Create a unified responsive web app with a Landing Mode Switcher (and hash routing `#teacher` and `#student`) containing two distinct portals:
1. **Teacher / Admin Portal (PIN Protected):** Used by teachers/wardens to display a live rotating QR code, monitor real-time IN/OUT status, manage students & device locks, and view security logs.
2. **Student Scanner Portal (Device Locked):** Used by students on their own smartphones to bind their device once and scan the Teacher's live QR code to mark their phone IN or OUT.

---

### 2. REAL-TIME ONE-TIME DYNAMIC QR SYSTEM (TEACHER PORTAL)
- Display a large, crisp, live **One-Time Dynamic QR Code** backed by a Firestore document (`active_qr/current`).
- **Modes:** Support `Auto Toggle` (automatically flips student's status between IN and OUT), `Force IN`, and `Force OUT`.
- **Controls:** Include `Pause / Resume` (blocks scanning when paused with a visual overlay) and `Manual Refresh QR` buttons.
- **Instant Auto-Rotation (CRITICAL):** When any student scans the active QR code, use a **Firestore Atomic Transaction** to validate and immediately mark that token as `USED`. The moment the Teacher's screen detects `status === 'USED'`, play a pleasant success beep, show a pop-up banner with the student's Name, Admission No, Box No, and IN/OUT action, and **automatically generate a brand-new QR token within 700ms**.
- **Strict Replay/Duplicate Blocker:** If anyone attempts to scan an expired, paused, or already-used QR code, reject it immediately, play a distinct low-pitched error buzz, display `"EXPIRED / ALREADY USED QR CODE"` on the student's screen, and record a `BLOCKED` entry in the Firestore logs.
- Show a live **Recent Scans (Last 5)** mini-feed directly below the QR code.

---

### 3. ANTI-PROXY SECURITY: ONE-TIME DEVICE BINDING (STUDENT PORTAL)
- Automatically generate and persist a unique `Device ID` (e.g., `DEV-XXXX-XXXX`) in `localStorage` along with basic OS/platform info.
- **First-Time Binding:** When a student opens the Student Portal for the first time, ask for their **Admission Number**. Verify it exists in Firestore:
  - If unbound (or matches the current `Device ID`), lock/bind this `Device ID` to the student's Firestore record.
  - **Proxy Blocking:** If that Admission Number is already bound to a *different* `Device ID`, block access immediately, play an error sound, display a red **Security Alert**, and log a `BLOCKED` proxy attempt in Firestore.
- **Student Dashboard (after verification):**
  - Show student profile card (Name, Admission No, Class, Box/Slot No, and current `IN` / `OUT` status badge).
  - Built-in back-camera QR scanner (e.g., `html5-qrcode`) with start/stop toggle and clear HTTPS/permission error handling.
  - Collapsible **"Enter Token Manually"** fallback input in case camera access is unavailable.
  - Display the student's own **Recent History (Last 5 entries)**.

---

### 4. STUDENT MANAGEMENT (SINGLE + BULK) & DEVICE LOCKS
In the Teacher Portal's **Devices / Students** tab:
- **Single Student Add & Edit:** Form with `Admission No` (required, unique ID), `Student Name` (required), `Class / Batch`, `Box / Slot No`, and `Parent WhatsApp Number`. Include Edit and Delete actions (with custom confirmation modal—no browser `alert()` or `confirm()`).
- **Bulk Add Students:**
  - Support uploading a `.csv` file.
  - Provide a **"Download Sample CSV Template"** button.
  - Support direct copy-paste from **Excel / Google Sheets** (auto-detect both comma-separated and tab-separated rows, skip header rows automatically).
  - Show a live counter (`X valid students ready`) before clicking **Upload All Students**.
- **Device Lock Management:** List all students showing whether their device is `Locked` (with masked Device ID & OS info) or `Not Bound Yet`. Provide a **"Reset Device"** button (with confirmation modal) so the teacher can unlock a student's account if they change phones or clear browser data.

---

### 5. LIVE STATUS DASHBOARD, WHATSAPP & LOGS
- **Status Tab:**
  - Live KPI cards: `Total Students`, `Phones IN`, `Phones OUT` (also show IN/OUT counts in the header).
  - Real-time search (by Name, Admission No, or Box No) and filter buttons (`All`, `OUT`, `IN`).
  - One-tap **Manual Toggle (Mark IN / Mark OUT)** button for teachers and a one-click **WhatsApp (`wa.me`)** alert button for parents.
- **Logs & Security Tab:**
  - Real-time chronological log of all `IN`, `OUT`, and `BLOCKED` (expired QR / proxy attempts) events with timestamps and notes.
  - Filter buttons: `All`, `IN`, `OUT`, `Blocked`.
  - **Export to CSV** button to download logs.

---

### 6. STRICT PASSWORD / PIN PRIVACY RULES (CRITICAL)
- Protect the Teacher/Admin Portal with a numeric PIN (4–8 digits) stored in Firestore (`settings/config`). Initialize it silently on first run (e.g., `1234` in code/Firestore) **ONLY as an internal fallback**.
- **ZERO HINTS POLICY:** NEVER display, mention, or hint at any default password/PIN anywhere on the login screen, placeholders, landing page, or public UI.
- **Admin-Only Visibility:** Only *after* the admin successfully unlocks the Teacher Portal, provide an **Admin Security Settings** section inside the Devices tab where the admin can:
  1. View the current PIN (masked as `••••` by default, revealed only when clicking a `Show / Hide` eye toggle).
  2. Update/change the PIN (4–8 digits) and save it to Firestore.

---

### 7. TECHNICAL & UX REQUIREMENTS
- Use **Firebase v11 Modular SDK** (Firestore + Anonymous Auth) with real-time `onSnapshot` listeners. Keep the Firebase configuration block clearly marked at the top so I can easily paste my own Firebase project credentials.
- Use Web Audio API to synthesize clean audio feedback (no external audio files needed): pleasant dual-tone beep for success, low double-buzz for blocked/error.
- Use custom toast notifications and custom modals for confirmations.
- Ensure the entire UI is clean, fast, thumb-friendly on mobile screens, and free of syntax or runtime errors.
```
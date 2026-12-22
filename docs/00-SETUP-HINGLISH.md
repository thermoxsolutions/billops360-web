# Setup — Step by Step (Hinglish)

**Lagega:** ~15 minute · **Kharcha:** ₹0 · **Chahiye:** ek Google account aur laptop/desktop browser.

> Mobile se mat kariye — Apps Script editor phone par theek se nahi chalta.

Poore setup mein aapko **sirf 2 lines edit** karni hain aur **ek hi function Run** karna hai.

---

## Checklist (poora safar ek nazar mein)

- [ ] **Step 1** — Apps Script project banaya
- [ ] **Step 2** — manifest file ON ki
- [ ] **Step 3** — 5 files paste kiye
- [ ] **Step 4** — 2 lines edit kiye (email + password)
- [ ] **Step 5** — `ONE_CLICK_SETUP` run kiya + permission di
- [ ] **Step 6** — log padha, IDs save kiye
- [ ] **Step 7** — `VERIFY_BACKEND_WORKS` run kiya
- [ ] **Step 7b** — `AUDIT_SHARING` run kiya (sab PRIVATE dikha)
- [ ] **Step 8** — Web app deploy kiya, `/exec` URL copy kiya
- [ ] **Step 9** — browser se health check pass
- [ ] **Step 10** — sheets ki privacy verify ki

---

## STEP 1 — Apps Script project banaiye

1. Browser mein kholiye: **https://script.google.com**
2. Usi Google account se login kariye jisme aap ye business chalana chahte hain.
   *(Jis account se login karenge, saari tenant sheets usi ke Drive mein banengi. Baad mein
   badalna mushkil hai — isliye shuru mein hi sahi account chuniye.)*
3. Left side mein **+ New project** par click kariye.
4. Upar `Untitled project` likha hai — uspar click karke naam rakhiye: **`BillOps360 Backend`** → Rename.

---

## STEP 2 — Manifest file ON kariye

1. Left sidebar mein **⚙️ Project Settings** (gear icon) par click kariye.
2. **"Show `appsscript.json` manifest file in editor"** wale checkbox ko **tick** kariye.
3. Wapas **`< >` Editor** (code icon) par aa jaiye.

Ab aapko files ki list mein `appsscript.json` dikhega.

---

## STEP 3 — 5 files paste kariye

Editor mein `Code.gs` naam ki ek default file hogi.

### 3a. `appsscript.json`

File list mein `appsscript.json` par click kariye. Jo bhi andar likha hai **sab select
karke delete** kariye, aur repo wali `backend/appsscript.json` ki poori content paste kar
dijiye. **Ctrl+S** (Mac: ⌘+S).

### 3b. Baaki 4 files

Har file ke liye: file list ke upar **➕** → **Script** → naam type kariye → Enter →
andar ka default `function myFunction() {}` delete kariye → repo wali file paste kariye → **Ctrl+S**.

| Naam jo type karna hai | Kaunsi file paste karni hai |
|---|---|
| `Code_Config` | `backend/Code_Config.gs` |
| `Code_Master` | `backend/Code_Master.gs` |
| `Code_Modules` | `backend/Code_Modules.gs` |
| `Code_Setup` | `backend/Code_Setup.gs` |

> Apps Script khud `.gs` laga deta hai — aap sirf `Code_Config` type kariye, `Code_Config.gs` nahi.

### 3c. Default `Code.gs` hataiye

`Code.gs` ke saamne **⋮** (teen dots) → **Delete file** → confirm.

**Ab check kariye:** file list mein exactly ye 5 hone chahiye —
`appsscript.json`, `Code_Config.gs`, `Code_Master.gs`, `Code_Modules.gs`, `Code_Setup.gs`.

> **Order ki tension mat lijiye.** Apps Script saari files ko ek hi global scope mein load
> karta hai, isliye kis file mein kya pehle hai, isse farak nahi padta.

---

## STEP 4 — Sirf 2 lines edit kariye

`Code_Setup.gs` kholiye. Bilkul upar ye 3 lines milengi:

```javascript
var SETUP_SUPER_ADMIN_EMAIL    = 'CHANGE_ME@example.com';
var SETUP_SUPER_ADMIN_PASSWORD = 'CHANGE_ME_Strong#123';
var SETUP_CREATE_DEMO_TENANT   = true;
```

Pehli do badal dijiye:

```javascript
var SETUP_SUPER_ADMIN_EMAIL    = 'ravi@mycompany.in';
var SETUP_SUPER_ADMIN_PASSWORD = 'Mera@Strong#2026';
var SETUP_CREATE_DEMO_TENANT   = true;
```

**Password ka rule:** kam se kam 8 characters, usme kam se kam **ek letter** aur **ek digit**.

**Ctrl+S** dabaiye.

> **Ye Super Admin kya hai?** Poore platform ka ek hi master account — aapka. Isi se aap saare
> businesses dekhenge, trial extend karenge, tokens banayenge, tickets ka jawab denge.
> Ye password kisi sheet mein save **nahi** hota — sirf uska salted SHA-256 hash Script
> Properties mein jaata hai. Isliye password khud kahin likh kar rakh lijiye.

---

## STEP 5 — `ONE_CLICK_SETUP` run kariye

1. Editor ke upar ek **function dropdown** hai (shayad `ONE_CLICK_SETUP` ya kuch aur dikha raha ho).
2. Usme se **`ONE_CLICK_SETUP`** chuniye.
3. **▶ Run** dabaiye.

### Permission screen — ghabraiye mat

Pehli baar Google 2 screens dikhayega. Ye normal hai — aapki hi script aapke hi Drive ka
access maang rahi hai.

**Screen 1:** *"Authorization required"* → **Review permissions**

**Screen 2:** *"Google hasn't verified this app"*

> Ye darawna lagta hai, par iska matlab sirf itna hai ki aapne apni private script ko Google
> ke public app store mein verify nahi karwaya — jiski zaroorat hi nahi hai.

- Neeche-baayein **Advanced** par click kariye
- Phir **Go to BillOps360 Backend (unsafe)** par click kariye
- Apna account chuniye → **Allow**

Script ye 5 cheezein maangegi (saari zaroori hain):

| Permission | Kyun chahiye |
|---|---|
| Spreadsheets | har business ka apna database banane/padhne ke liye |
| Drive | tenant sheets ko private folder mein rakhne aur backup ke liye |
| External requests | WhatsApp Cloud API / Anthropic API ke liye |
| Send email | signup aur password-reset OTP bhejne ke liye |
| Manage triggers | raat ka automatic backup lagane ke liye |

### Chalne mein ~30–60 second lagenge

Niche **Execution log** khulega. Ye dikhna chahiye:

```
[1/4] Master Sheet + private Drive folders ...
[2/4] Super Admin account ...
[3/4] Demo business ...
[4/4] Maths & security self-test ...
      SAB PASS — GST, round-off, discount, parking fare, FY series,
      formula-injection guard, entitlement maths: sab sahi.

==========================================================
  SETUP COMPLETE
==========================================================
```

Agar `SAB PASS` nahi dikha — **ruk jaiye**, aage mat badhiye, aur log ki error neeche
Troubleshooting table se milaiye.

---

## STEP 6 — Log se ye 3 cheezein sambhal kar rakhiye

Execution log mein neeche ye milega:

```
  Master Sheet : https://docs.google.com/spreadsheets/d/1AbC.../edit
  Report feed key (Claude Mode 2 ke liye) :
    xK9mP2vL...
```

1. **Master Sheet URL** — isko bookmark kar lijiye. Yahan platform ka saara data hai.
2. **Report feed key** — Claude ke live report feed ke liye. Kisi safe jagah save kariye.
3. **Demo login** — `demo@billops360.test` / `Demo@12345`

Ye sab baad mein dobara dekhna ho to editor mein **`SHOW_SETUP_STATUS`** run kar dijiye.

> Apne Google Drive mein jaakar dekhiye — ek nayi folder **`SaaS_Tenant_DBs`** bani hogi,
> jisme Master Sheet, demo business ki sheet, aur `SaaS_Backups` folder honge.

---

---

## STEP 7b — Sharing audit (security check)

Spec ka rule hai: **koi bhi sheet "Anyone with the link" par nahi honi chahiye.**
Ye khud check kar lijiye — function dropdown se **`AUDIT_SHARING`** chuniye -> **Run**.

Ye kuch badalta nahi, sirf report deta hai: master sheet, tenant DB folder, backup
folder aur har tenant sheet ki `access`, `permission`, editors aur viewers.

```
Master Sheet
    access     : PRIVATE   (safe)
    permission : NONE
    editors    : koi nahi
    viewers    : koi nahi
...
RESULT: SAB PRIVATE HAI. Koi public link nahi mila.
```

Agar kahin `ANYONE_WITH_LINK` dikhe to turant us file ko Drive mein kholkar
Share -> "Restricted" kar dijiye. Naye tenant sheets apne aap PRIVATE banti hain
(`provisionTenant_` har sheet par `setSharing(PRIVATE, NONE)` lagata hai), isliye
normally ye audit hamesha clean aana chahiye.

Mahine mein ek baar chala lena acchi aadat hai.

## STEP 7 — Backend sach mein kaam kar raha hai? Check kar lijiye

Deploy karne se **pehle** ye confirm kar lena behtar hai.

Function dropdown se **`VERIFY_BACKEND_WORKS`** chuniye → **▶ Run**.

Ye demo business par poora flow chala kar dekhta hai: login → products → menu → parking
slabs → ek test bill → PIN ke bina void block → dashboard → Claude pack → logout.

```
1. Login            : OK  (Demo Mart, Dhaba & Parking)
   Trial bacha hua  : 30 din
2. Products         : 8 items
3. Menu             : 10 items
4. Parking slabs    : 6 categories
5. Test bill        : OK  INV/26-27/0001  ₹285.00
   Void (PIN check) : OK — bina manager PIN ke void block hua
6. Dashboard        : OK  net ₹285.00
7. Claude pack      : OK  (1842 chars markdown)
8. Logout           : OK — token invalid ho gaya
```

Sab `OK` dikhe to backend bilkul taiyaar hai.

---

## STEP 8 — Web app deploy kariye

1. Upar-daayein **Deploy** → **New deployment**.
2. Baayein taraf **⚙️ gear icon** → **Web app** chuniye.
3. Form bilkul aise bhariye:

| Field | Kya daalein | Kyun |
|---|---|---|
| Description | `v1.0.0 Phase 1` | apni pehchaan ke liye |
| **Execute as** | **Me (aapka email)** | script ko aapke Drive ka access chahiye taaki wo tenant sheets khol sake |
| **Who has access** | **Anyone** | bina login wala browser `login` aur `signup` call kar sake |

> **"Anyone" se data public to nahi ho jayega?**
> Nahi. Iska matlab sirf itna hai ki **URL** reachable hai. Har call par backend khud session
> token check karta hai, tenant server-side resolve karta hai, aur RBAC lagata hai. Bina valid
> token ke `UNAUTHORIZED` milta hai. Agar yahan "Only myself" rakh diya, to aapke customers
> kabhi login hi nahi kar payenge.

4. **Deploy** dabaiye.
5. Jo **Web app URL** mila use **copy** kar lijiye. Aisa dikhega:

```
https://script.google.com/macros/s/AKfycbx.........../exec
```

**Isko sambhal kar rakhiye** — Phase 2 ka frontend isi par baat karega.

---

## STEP 9 — Browser se final check

Address bar mein apna `/exec` URL paste kariye aur aakhir mein `?action=health` jod dijiye:

```
https://script.google.com/macros/s/AKfycbx.../exec?action=health
```

Ye dikhna chahiye:

```json
{"ok":true,"code":"OK","message":"","data":{"app":"BillOps360","version":"1.0.0",
"server_time":"2026-12-22T18:54:41","tz":"Asia/Kolkata","configured":true},"meta":{}}
```

`"configured":true` ka matlab — **sab set hai.** 🎉

### Chaahein to terminal se bhi test kar lijiye

```bash
URL="https://script.google.com/macros/s/AKfycbx.../exec"

# demo owner se login
curl -sL -X POST "$URL" -H 'Content-Type: text/plain;charset=utf-8' \
  -d '{"action":"login","payload":{"email":"demo@billops360.test","password":"Demo@12345"}}'
```

> `curl` mein **`-L` zaroori hai** — Apps Script pehle `googleusercontent.com` par redirect
> karta hai, phir JSON deta hai. `-L` ke bina khaali response milega.

---

## STEP 10 — Privacy verify kariye (skip mat kariye)

1. Google Drive mein **`SaaS_Tenant_DBs`** folder kholiye.
2. Folder par right-click → **Share**.
3. Confirm kariye ki **"Restricted — Only people with access"** likha ho.
   Agar **"Anyone with the link"** dikhe to **abhi badal dijiye**.

Tenant sheets isi folder se permission inherit karti hain, isliye folder private hai to saari
businesses ka data private hai.

---

# Ho gaya — ab kya hai aapke paas

| Cheez | Status |
|---|---|
| Master registry sheet (9 tabs) | bana hua |
| Private tenant-DB folder | bana hua |
| Backup folder + raat 1:15 IST ka automatic backup | laga hua |
| 4 plans (Free Trial, Starter, Pro 90-din, Pro Yearly) | seed ho chuke |
| Super Admin account | aapka |
| Demo business (products, menu, tables, parking slabs) | testing ke liye taiyaar |
| 113 API actions, live | deploy ho chuke |

**Login karne ke do raste (Phase 2 ke UI se):**
- Aapka Super Admin → seedha **Super Admin Console** khulega
- `demo@billops360.test` / `Demo@12345` → normal business ka dashboard

---

# Troubleshooting

| Error / dikkat | Wajah | Hal |
|---|---|---|
| `RUKIYE: upar SETUP_SUPER_ADMIN_EMAIL mein apna asli email daaliye` | Step 4 skip ho gaya | `Code_Setup.gs` ki pehli 2 lines edit kariye, Ctrl+S, dobara Run |
| `RUKIYE: password kam se kam 8 characters` | password kamzor hai | letter + digit ke saath 8+ characters rakhiye |
| `ReferenceError: APP is not defined` | `Code_Config.gs` paste nahi hua ya adha paste hua | file dobara poori paste kariye, Ctrl+S |
| `ReferenceError: setupMasterPlatform is not defined` | `Code_Master.gs` missing | wo file add kariye |
| `Script Property "MASTER_SHEET_ID" is not configured` | `ONE_CLICK_SETUP` chala hi nahi | Step 5 dohraiye |
| `Exception: You do not have permission to call ...` | permission screen cancel ho gaya tha | dobara Run → Advanced → Go to (unsafe) → Allow |
| Health check par `"configured":false` | script properties khaali hain | `SHOW_SETUP_STATUS()` run karke dekhiye kya missing hai |
| Browser par JSON ki jagah login page | deployment mein "Who has access" galat hai | Manage deployments → Edit → **Anyone** → Deploy |
| `curl` se khaali response | `-L` flag nahi laga | `curl -sL` use kariye |
| Code badla par purana behaviour | nayi version deploy nahi hui | neeche "Code update" wala section padhiye |
| `Service invoked too many times: email` | Gmail ka ~100/din limit | kal tak rukiye, ya Google Workspace account par shift kariye |
| `Lock timeout` ya `RATE_LIMITED` | ek saath bahut requests | thodi der baad retry — ye jaan-boojh kar lagaya gaya hai taaki duplicate bill na bane |
| Demo tenant dobara nahi banta | pehle se maujood hai | normal hai; purana use kariye ya Master Sheet se uski row hata kar dobara run kariye |

---

# Code update karne ka sahi tareeqa

Jab bhi aap `.gs` file badlein (Phase 2–6 mein hoga):

1. File mein change kariye → **Ctrl+S**
2. **Deploy** → **Manage deployments**
3. Apni deployment ke saamne **✏️ pencil** icon
4. **Version** dropdown → **New version**
5. **Deploy**

> **New deployment mat banaiye.** Usse **naya URL** milta hai aur aapka frontend purane URL
> par call karta rah jayega. `Manage deployments → Edit → New version` se URL wahi rehta hai.

---

# Optional — jab chahein tab lagaiye

Ye sab **baad mein** bhi ho sakta hai. App inke bina bhi poora chalta hai.

**Project Settings → Script Properties → Add script property**

| Property | Kiske liye | Na ho to kya hoga |
|---|---|---|
| `WHATSAPP_CLOUD_TOKEN` | Meta WhatsApp Cloud API ka permanent token | Mode B band, par free `wa.me` link (Mode A) chalta rahega |
| `WHATSAPP_PHONE_ID` | Meta ka phone number ID | same |
| `ANTHROPIC_API_KEY` | app ke andar live "Ask AI Analyst" | free Report Pack download karke Claude mein paste kar sakte hain |
| `RAZORPAY_WEBHOOK_SECRET` | dummy payment hata kar asli gateway | dummy checkout + token redeem chalta rahega |

Super Admin ka password badalna ho: `Code_Setup.gs` mein naya password likhiye, phir
**`CHANGE_SUPER_ADMIN_PASSWORD`** run kar dijiye.

---

# Aage kya

Backend live hai, par abhi **UI nahi hai** — sirf API. Dekhne-chalane wali screens Phase 2
se aati hain.

Phase 2 mein sirf ek file mein ye URL daalna hoga:

```javascript
// frontend/assets/js/config.js
window.APP_CONFIG = {
  API_BASE_URL: 'https://script.google.com/macros/s/AKfycbx.../exec',
  APP_ENV: 'prod',
  APP_NAME: 'BillOps360'
};
```

Chat mein **`NEXT`** likhiye — Phase 2 (login, signup+OTP, trial banner, dummy checkout,
Super Admin Console, offline queue, keyboard shortcuts) aa jayega.

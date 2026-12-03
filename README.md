# DSR Updater (up to 300,000 rows × 75 columns) — GitHub + Vercel

Static site: `index.html`, `core.js`, `fflate.min.js` (all three in the same folder). No build step. Everything runs in the browser; no data is uploaded anywhere.
Deploy: commit the three files to a GitHub repo → Import in Vercel → Framework Preset "Other" → Deploy.
Browser: desktop Chrome/Edge, 8 GB RAM. Only .xlsx/.xlsm/.csv. Work is not saved before Download (page refresh = data lost).

## Look & feel
New design: stepper tabs (✓ badge once a step is done), glass header, Light/Dark mode (🌙 button, remembered), a progress line running at the top while loading, collapsible sections, and "ℹ️ Help" to show/hide long explanatory lines.

## Flow
Tabs: **1 Master → 2 Order Data → 3 Invoice → 4 FM Mile → 5 Last Mile → 6 View & Download → 7 Report Dashboard**. This is only a sequence, not a requirement: after Master (and the 5 important columns), you can run any step at any time, in any order.
If the wrong file was uploaded, just choose another file without refreshing: the old result/mapping is cleared, lookup columns stay (if the names are the same), and the check in Step 2 runs again automatically. You can choose a file with the same name again. If a wrong file has already updated the DSR, use ↩ Undo (last 5 steps), or upload the Master again (everything resets).
Header **🔄 Update Order Data** = the whole of Step 2 in one click. The header's "ℹ️ Help text" shows/hides long lines.

## Step 2 · Order Data (AOrder_Data_Final_Remark_and_Remark_Rules.docx)
Lookup + column mapping (14 pairs, automatic) → add missing orders → **Phase 1** (new rows) → status update (④) → **Phase 2** (new + old rows matched with the order data) → Courier (AWB if tracking exists, otherwise 0) → Special rule → Month/Week/Time/Date from Order Date.
Targets by Process By × Payment Status × Courier:
| Process By | PD | PR | PU |
|---|---|---|---|
| Bulk, India | Dispatch Pending At India WH / WH Working | Order Cancelled / WH Working | Dispatch Pending At India WH / Reseller Payment Not Done |
| Bulk9 | Bulk9 Order Dispatch Pending AT India WH / WH Working | Order Cancelled / WH Working | Bulk9 Order Dispatch Pending AT India WH / Reseller Payment Not Done |
| China, China-CJ, Courier AWB | Invoice Not Prepared / Processed By China | Order Cancelled / Processed By China | Invoice Not Prepared / Reseller Payment Not Done |
| China, China-CJ, Courier blank/0 | Not Processed By China / Not Processed By China | Order Cancelled / Cancelled By China | Not Processed By China / Reseller Payment Not Done |
| Blank/0 | WH Not Assigned / WH Not Assigned | Order Cancelled / WH Not Assigned | WH Not Assigned / Reseller Payment Not Done |
- **Phase 1:** only where Final Remark and Remark are both blank/0.
- **Phase 2:** Final Remark is blank/0 or one of: Bulk9 Order Dispatch Pending AT India WH, Dispatch Pending At India WH, Invoice Not Prepared, Not Processed By China, WH Not Assigned. (For a blank Process By, both must be blank.) The old "Bulk9 Order Pending" is also treated as part of this list; matching is not case-sensitive.
- **Special rule:** Username = onestopbulk and Final Remark is one of (blank, Bulk9 Order Dispatch Pending AT India WH, FM Intrasit, Dispatch Pending At India WH, Invoice Not Prepared, Not Processed By China, WH Not Assigned, Reached AT India WH) → Order Cancelled / DF Order Cancelled. There is no payment status condition (it is not in the document); you can choose "PR only" from the Payment dropdown. It is applied after Phase 1/2. Everything is editable.
- For any other Process By value (such as "Price Hold") there is no rule; the row stays as it is.

## Step 4 (tab 4) · FM Mile
The FM file columns are fixed (auto mapping; you can add more with "+ Column add"): pickup date → Pick up from SFC · Recd at SZN WH Dt. → Date of receiving in FW HUB / MCI · HAWB No. → Transporter AWB · date → Flight Connect date · Actual arrival → Date arrival at Indian Customs · customs cleared dt. → Date of Customs clerance · delivery at GGN WH → Arrival in Indian Warehouse.
After the fill: if the DSR "Arrival in Indian Warehouse" has a date and Final Remark is in the list (Bulk9 Order Dispatch Pending AT India WH, Dispatch Pending At India WH, FM Intrasit, Invoice Not Prepared, Not Processed By China, WH Not Assigned) → Reached AT India WH / WH Working. Untick = remove from the list; use "+ Add" to add a new remark. The new Final Remark/Remark are editable. Default: only rows matched with the FM file (choose Whole DSR from the dropdown).

## Step 5 (tab 5) · Last Mile (ALogistics_Logic.docx)
First choose the **courier / logistics company** at the top (15 couriers + 10 aggregators). That courier's columns (lookup, A/B/C) are remembered after an update and applied automatically when you upload the file next time. Lookup runs in order (if the first does not match, the next column is tried). A match fills the DSR date only if it is empty. If a date is filled (new or old) and Final Remark is in the list:
- **A Pickup:** → Last Mile Intrasit / Last Mile Intrasit. List: blank, Bulk9…, FM Intrasit, Dispatch Pending…, Invoice Not Prepared, Not Processed By China, WH Not Assigned, Reached AT India WH.
- **B Delivery:** → Delivered to end buyer / Shipment Delivered. List: the one from A + **Last Mile Intrasit**.
- **C RTO:** → Order Cancelled / RTO Received. List: the one from B + Delivered to end buyer + Order Cancelled.
If the date is empty, nothing changes. Below the result a "Check" is shown (how many rows have a real value in the logistics column). N/A/NA/null/- are treated as empty.

## Step 3 (tab 3) · Invoice (AInvoice_Final_And_Remarks.docx)
Auto mapping: Shopperr Invoice Number ← invoice number, Invoice Received Date ← Received (or Received date), SFC Qty ← QTY, SFC Value ← TOTAL PRICE(RMB), Shopperr Invoice Date ← Date (or Invoice Date), Invoice SKU ← SKU. If one order has several invoice rows, **SFC Qty / SFC Value are added up (sum)**, and the different SKUs go into **Invoice SKU** separated by commas. Matched orders only. All Final Remarks in the DSR are shown as checkboxes (default: blank, Bulk9…, Dispatch Pending…, Invoice Not Prepared, Not Processed By China, WH Not Assigned). If the Invoice Number is filled and the Final Remark is in the selected list → FM Intrasit / FM Intrasit.

## Download
Green header, borders, auto column width, freeze + filter. "⚙ Download options": keep other sheets/pivot, fill empty cells with 0 (except formula columns). Before download, the Month/Week/Time/Date columns are filled automatically (⑤ in tab 6).

## Tab 7 · Report Dashboard (new sheet "Report Dashboard" added on download)
All reports in one sheet, one below the other; on screen too there are cards + a table (click a card/button to switch reports). On a repeat download, the old Report Dashboard sheet is replaced by the new one; other sheets/pivots are safe. Untick the tab 7 checkbox and the sheet will not be added. All columns are selected automatically by name (you can change them). Counting is by Process By: Bulk9 / Bulk / India / China / China-CJ, everything else Other (what went into Other is shown below). The week method comes from "Week method" in tab 6.
1. **Active Orders:** Final Remark is in the list (Bulk9 Order Dispatch Pending AT India WH, Dispatch Pending At India WH, FM Intrasit, Invoice Not Prepared, Reached AT India WH; "Not Processed By China" is not counted as Active). Month/Week/Date = Order Date.
2. **Shipments Dispatched:** "Dispatch from Indian warehouse" has a date. 3. **Shipments Delivered:** a date in "Delivery to End Customer". 4. **Shipments RTO:** a date in "RTO Received date". For these three, Month/Week/Date default to that same date column (you can choose Order Date from the dropdown).
5. **China Not Process:** Process By China / China-CJ and Final Remark = Not Processed By China / WH Not Assigned; warehouse-wise count.
6. **FM Mile Report:** Shopperr Invoice Number filled + a date in Arrival in Indian Warehouse = FM Delivered; empty date = FM Intrasit. Month/Week/Date = Pick up from SFC. Rows with an empty invoice number are not counted.
**Manual add/remove:** there are checkboxes (untick = remove) and a "+ Add" box in the Active Orders Final Remark list, the China Not Process Final Remark list and the Warehouse list. The default rules are fixed in the code; any change you make goes back to default on refresh.
A row whose date is empty or not understood goes into the "(date not found)" row.

## v7 changes (Changes.docx)
Tab 6 = Report Dashboard, tab 7 = View & Download. Language selector in header (English default, Hindi, Chinese for main labels). Dashboard shows Month wise by default (View dropdown for Week / Date). "Export details" button downloads the full DSR rows of the selected report. Delivered/Dispatched/RTO count only rows with a valid date in their own column (no "date not found" row). China Not Process is now by Order Date (month/week/date, warehouse columns). FM Mile Report = Shopperr Invoice Number count by Pick up from SFC date. New report 7: OneStopBulk (China/China-CJ + Username onestopbulk): FM Delivered, FM Intrasit, Not Processed By China, Days Taken (avg of Order Date − Arrival in Indian Warehouse).

## v8
Excel Report Dashboard sheet: month wise only, colourful KPI cards, report banners, data bars on totals, peak-month line. On-screen tool shows Month + Week + Date as before. OneStopBulk report: Days Taken removed from the table; it is added order-wise as a column in "Export details".

## v12
Phase 2 now also updates rows whose (Final Remark, Remark) is a pair the rules generated earlier (e.g. Order Cancelled / WH Working, WH Not Assigned / WH Not Assigned), so Payment Status flips PD/PR/PU change the remarks. New dropdown "Overwrite: ANY Final Remark" for matched rows.

## v13
Phase 1 / Phase 2 / Special rule follow AOrder_Data_Final_Remark_and_Remark_Rules.docx exactly (Phase 2 only where Final Remark is blank/0 or one of the 5 pending-like values; blank Process By needs both blank). Step 1 important columns (Process By, Payment Status, Final Remark, Remark, Courier) are auto-selected by header name when not chosen. Optional "ANY Final Remark" override remains.

## v15 (this_one.docx)
PR rule runs before Phase 1/2 targets: Payment Status PR and Final Remark blank/0 or one of (Bulk9 Order Dispatch Pending AT India WH, Dispatch Pending At India WH, FM Intrasit, Invoice Not Prepared, Not Processed By China, Reached AT India WH, WH Not Assigned) → Order Cancelled / WH Working (Bulk, India, Bulk9); China + AWB + Shopperr Invoice Number filled → Cancelled During FM Intrasit; China + AWB + invoice blank/0 → Processed By China; China + no courier + invoice blank/0 → Cancelled By China (courier blank + invoice filled: falls back to Phase 1/2). New Step 1 column: Shopperr Invoice Number.

## v17
PR + Final Remark = Last Mile Intrasit and Remark = Last Mile Intrasit (any Process By, any Courier) → Order Cancelled / Cancelled During LM Intrasit.

## v18
Last Mile: only Pickup/Delivery/RTO dates are filled (no Final Remark/Remark change); new D step fills "Courier Remark" for matched orders. New tab "Order Shipped" (before Last Mile): fills a chosen date into "Dispatch from Indian warehouse" by Order Serial / Tracking Number / Market Place Order ID, then sets Last Mile Intrasit where Final Remark is eligible. The loaded DSR is saved in the browser (IndexedDB) and restored after refresh.

## v19 · Cloud save (Vercel Hobby + Upstash free)
1. Upstash: create a free Redis database, copy REST URL + REST token.
2. Vercel project -> Settings -> Environment Variables: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN (or the KV_REST_API_URL / KV_REST_API_TOKEN that the Vercel-Upstash integration adds) and DSR_KEY (any long password you choose). Redeploy.
3. Open the site, Step 1 -> "Cloud save": enter DSR_KEY, Save key, then Save / Load. The function is api/dsr.js (requests are ~600 KB each, under Hobby's 4.5 MB body limit).

## v20
Cloud save is no longer done after every step. It runs (a) when you press "Save DSR to cloud" any time, and (b) automatically once when the final DSR is downloaded (View & Download), if the tick is on (remembered).

## v21
The Master Excel is copied into memory when selected (no more dependence on the file staying unchanged on disk). If copying the original sheets fails during download, a plain DSR is downloaded instead of an error. Auto cloud save no longer pops an alert when no key is set.

## v22 · Manifest Scan (new tab 9, nothing else changed)
New tab **📷 Manifest Scan** (rules from Manifest_Rules.docx, format from Manisfest_Fomat.xlsx). Pop-ups, checked in this order: Already Scanned (duplicate) → NA (AWB not in DSR) → Payment PR = Refunded (any Final Remark / user) → User Name onestopbulk = DF Order → PD + (Bulk9 Order Dispatch Pending AT India WH, Dispatch Pending At India WH, FM Intrasit, Invoice Not Prepared, Not Processed By China, Reached AT India WH, WH Not Assigned) = Please Ship → PD + (Last Mile Intrasit, Delivered to end buyer) = Already Shipped → PU + same list as Please Ship = Unpaid Order → anything else = "No rule matched (keep aside & check)".
Before scanning: choose Courier (list or type manually), pickup address (can be saved and re-selected), pickup boy, mobile, time, vehicle. Scan with a USB/Bluetooth scanner, keyboard, or the mobile camera (Chrome on Android; needs BarcodeDetector). Scans are saved in the browser (survive refresh).
Downloads: **Complete Excel** (Summary + one sheet per pop-up, DSR columns in the same order + Scan Time) and **Manifest** (Please Ship only, as per the manifest format; Product Name = first 15 characters). DSR columns (AWB, Payment Status, Final Remark, User Name, Product Name, Recipient Name/Phone, SKU, Total Amount) are auto-selected by header name and can be changed.
Mobile ↔ computer: add file `api/scan.js` (same Upstash env vars + DSR_KEY as api/dsr.js). On the mobile: Step 1 → save key → "Load DSR from cloud" → scan; on the computer: Manifest Scan tab → "Sync scans" → download.

## v23 (Manifest Scan)
Pickup boy / mobile / time / vehicle fields removed (blank on the manifest, fill by hand). Pickup addresses are added once ("➕ Add new address"), saved in the browser and selected from a list. Pop-up replaced by an inline result banner + a scan log (latest on top, no need to close anything). If no DSR is stored in the browser, it is loaded automatically from the cloud copy (when the access key is saved). Mobile: header is no longer sticky and the tab menu wraps, so all tabs are visible without sideways scrolling.

Addresses are also synced through the cloud (api/scan.js ops addr-get/addr-set), so an address added on one device shows on the others (key must be saved on each).

v25: Manifest Scan tab has its own access-key box + 'Load DSR from cloud' (for mobile); no alert popups when the DSR is not loaded; louder, different beeps per result.

## v26 · Manifest Scan (only this tab changed)
Sessions = date + courier + pickup address + scanner. ▶ Start / ⏸ Pause / ▶ Resume / ✔ Scanning complete; starting another courier pauses the previous session of the same scanner, so you can switch and resume later. Every scan stores its date, courier, address and scanner. ③ has Date / Courier / Pickup address filters: Complete Excel follows the filters (extra columns Courier, Pickup Address, Scanned By + a sessions table in Summary); Manifest needs ONE date + ONE courier + ONE address (only that group's Please Ship AWBs). Scans sync to the other device automatically (tab refreshes every 15 s). "Delete selected date's scans" replaces "Start a new batch" (api/scan.js got the op clear-date; chunk ids now start with the date).

## v27 (Manifest Scan)
② shows only the current scanner's scans (switch to "All scanners" if needed). ③ has a Scanner filter (defaults to the scanner who is logged in by name) and a tick box on every session: ticked sessions are the only ones used by Manifest / Complete Excel (nothing ticked = everything in the filters). A manifest still needs one date + one courier + one pickup address; a partial selection gets its own Manifest No. suffix and the scanner names in the file name.

## v28 (Manifest Scan)
A session marked Scanning complete is locked (no Resume, cannot be started again; "done" always wins when syncing). "☑ Select all" / "☐ Clear selection" tick every session in the current filters (one date or All dates). Manifest for several groups = one ZIP with one manifest per date + courier + pickup address; Complete Excel covers all ticked sessions in one file.

## v29 (Manifest Scan)
Delete is admin-only (per-scan ✕, "Delete selected date's scans", delete saved address): add env var ADMIN_KEY in Vercel, then use "Admin login" in ①. Deleting a date writes a tombstone so mobile and computer both delete it. The scan log shows the last 3 scans and scrolls. api/scan.js enforces admin for del/clear ops (non-admin address saves can only add).

## v30 (Manifest Scan)
Round 2: when a session is complete, ▶ Start asks to open Round 2, 3... (the completed round stays locked). A scanner can remove his own wrong scan while the session is not complete; deleting a date, a saved address or completed scans is admin-only.

## v31
Last Mile step D writes the courier remark into the chosen courier's own DSR column ("<Courier> Courier Remark", e.g. Shiprocket / Bluedart / India Post Courier Remark; spaces and case ignored). Menu: on computers the tabs wrap / compact instead of scrolling.

## v32
Last Mile: the courier dropdown id is now t3cou (it clashed with the step C "overwrite dates" checkbox id t3co, so that checkbox never worked).

## v33
* Cloud DSR save: the original Excel is uploaded once (reused while the file is unchanged), each save replaces the previous cloud copy, leftovers of failed saves are removed (api/dsr.js: gc). Optional "Keep scanners updated" auto-save.
* Manifest Scan: scans are saved in small pieces in the browser (no more page freezes), camera ignores the same barcode for 8 s, "Scans" counts unique AWBs (re-scans in their own column), admin button "Remove accidental double scans", cloud scans no longer carry the full DSR row (details come from the DSR), DSR auto-update from the cloud while scanning and automatic matching of earlier "Not in DSR" scans.

## v34
* Voice: every scan result except "Please Ship" is spoken (Hindi or English, also "scanning not active / DSR not loaded"); test button + on/off in ②.
* Admin: name + password login (Vercel: ADMIN_KEY for one shared password, or ADMIN_USERS="Ravi=pass1;Amit=pass2" for named admins), stays logged in after refresh (12 h), badge in the header, "Admin log" (who deleted what).
* Header: ☁ Save DSR / ☁ Load DSR always visible (asks for the access key the first time).

## v35
* The DSR loads from the cloud by itself when a device has none, and refreshes by itself when a newer one is saved (only if this device has no unsaved changes). Toggle: "Load / refresh the DSR from the cloud automatically" in Cloud save.
* India Post sessions: a weight box appears with the result pop-up. After a Please Ship the weight is REQUIRED before the next scan (and before completing the session); for every other result it is optional. Weight is saved in grams (g / kg selector), synced to the other devices, shown in the log, in Complete Excel (Weight (g)) and in the manifest Remarks ("Weight: 450 g").

## v36
A repeated read of the same AWB keeps the 5-second ignore window open (a parcel held under a scanner counts once). Admin: "Remove accidental repeat reads" (chain rule, 10 s) and "Remove ALL re-scans of the selected date". Headings/legend explain Scans vs Re-scans.

## v37 · RTO / Returns (new tab 10, mobile friendly)
Scan / type AWB, Order Serial or Marketplace Order ID -> matched in the DSR -> details shown (no photo) -> user fills Non-saleable + Remark (Saleable = Product Quantity, Bucket = Process By, Account Name = Username; no Claim for RTO) -> saved, synced to the computer (api/rto.js, same env vars), Excel report with Day / Week / Month / User / Remark / Bucket filters + Summary sheet. Deleting an entry is admin-only.

## v38 · RTO / Returns redesigned from RTO_Format.png
Return processing card (SKU, Order, Bucket, Status, Ordered / Received / Remaining, Saleable / Non-saleable / Damage, Remark, Account Name, no Claim, no photo), beeps, instant next scan, scanning sessions (Pause / Resume / Complete / Round 2), partial returns with Already scanned warning, each user sees only his own data and the admin sees everyone, main report + user-wise ZIP.

## v39 · RTO: merged orders
One scan opens the whole order (all DSR rows with the same Marketplace Order ID: split parcels + multi-SKU merged), shows order qty and every SKU (Ordered / Received / Remaining), and the user enters Received, then Saleable / Non-saleable / Damage per SKU (Saleable + Non-saleable + Damage must equal Received). Entries are stored per SKU line; reports show Ordered and Received.


## v40 · Login, users & roles (NEW)
* One login for the whole tool (no separate "Admin login" per menu). The shared access key (DSR_KEY) is no longer typed by users.
* **Only the admin creates users** (tab "👥 Users & Roles", visible to admins only). Nobody can create their own user.
* **Roles** decide which menus a user can open (Master, Order Data, Invoice, FM Mile, Order Shipped, Last Mile, Report Dashboard, View & Download, Manifest Scan, RTO / Returns). The admin creates / edits roles with tick boxes and gives each user one role. Starter roles: DSR Operator, Scanner, RTO Operator, Viewer.
* A user without a menu does not see it, and the server (api/dsr, api/scan, api/rto) refuses the data too.
* **Delete / remove is admin-only**: deleting RTO entries, scan dates, saved addresses, clearing the saved DSR, users and roles. (A scanner can still remove his own single wrong scan while the session is open, as before.)
* The user name of the scanner / RTO screens is the login name (locked).
* Admin can disable, enable, delete a user and reset a password. Users can change their own password (click the name in the header).
* Admins are defined in Vercel: `ADMIN_USERS` = `Ravi=pass1;Amit=pass2` (or the old single `ADMIN_KEY`). Add `AUTH_SECRET` = a long random text (if missing, DSR_KEY is used). Redeploy after changing env vars. Upstash env vars are the same as before.
* After 8 wrong passwords a user name is blocked for 15 minutes. Login stays for 12 hours.
* New files: `api/auth.js`, `api/_auth.js` (keep both in the `api` folder).

## v42 · RTO / Returns
* **SHORT received:** every SKU line has a SHORT box (Remaining − Received). Default is Received = Saleable = remaining qty, so the user changes only when something is different. Short shows in the entries table, the totals, the day/week/month summary, the Excel (column + summary tables) and there is a filter "Only SHORT received". If the rest of the parcel arrives later, the earlier short disappears automatically.
* **Layout:** the pause/complete banner and the scan box stay fixed at the top while the form is open; order info and SKU boxes are side by side; remark + account name in one row; press Enter in a quantity box to Submit. The name box is hidden (the login name is used).
* **Pause / Resume / Complete:** buttons in the top banner and in the Sessions table. "Start / resume scanning" now resumes the user's last unfinished session even from an earlier day.
* **User-wise report:** each user sees and downloads only his own entries (day / week / month summary, Excel); the admin sees all users and can download a ZIP with one Excel per user.

## v43
* RTO report now shows two visible tables: **User-wise report** (each user's totals) and **User + Day** (who scanned how much on which day). The Excel has the same tables. A normal user sees only his own rows; the admin sees everyone.
* **Edit and delete of an RTO entry are admin-only** (✎ and ✕ appear only for the admin). A user who made a mistake asks the admin.

## v44
* RTO report: only ONE table on the screen by default (admin: user → day with a total per user; user: his own days). The day/week/month summary and the entries list appear when a filter is used (date, user, remark, bucket, short, search). The Excel download always contains everything.
* "Scanning sessions" is collapsed by default; finished sessions with no entries are hidden; the admin can delete a session (🗑) together with its entries.

## v45
* RTO report (admin): every row of the main table has **🗑 Delete** (that user's entries of that day) and every user's total row has **🗑 Delete all** (all the days shown by the filters). A confirmation shows how many entries will be removed.

## v46 · China Club (new menu, nothing else changed)
* New menu **🧾 China Club**: upload the commercial invoice files (.xls / .xlsx, many together). The invoice **Worksheet** and the order sheet are merged into ONE Club sheet (Date, invoice number, CFF ORDER NO., ISTORE ORDER NO., SHOPPERR ORDER NO., SKU, DESCRIPTION, QTY, UNIT PRICE, TOTAL PRICE, TOTAL PRICE(RMB), Received Date).
* **Date** = invoice date from the Worksheet. **Received Date** = the date in the file / folder name (2026-12-02_CommercialInvoice…); if a name has no date the picked date is used; it can be changed per file.
* Each file is checked against the invoice TOTAL (qty, USD, line count). A duplicate invoice number is flagged.
* Every download is saved in **Old reports**: filter by received date / invoice / user, download one report, ticked reports or everything shown as one Excel. Users see their own reports; only the admin can delete.
* New files: `club.js`, `api/club.js` (and `api/_auth.js` now knows the "China Club" menu). In 👥 Users & Roles tick **China Club** for the roles that may use it (a starter role "China Club" is created for new setups).

## v47
* China Club Excel now has TWO sheets in ONE file: **Worksheet** (invoice lines: S/NO., Invoice Number, BOX NO., DESCRIPTION, PRODUCT CODE, HS CODE, N.W, G.W, QTY, UNIT PRICE, TOTAL PRICE) and **Sheet1** (Club format). The merged box cells of the invoice are changed to simple rows: S/NO. and BOX NO. are repeated on every row (weights stay on the first row of a box so totals are not doubled). Old reports download with both sheets too.

## v48 — Speed (Manifest Scan, RTO, DSR download)
- Manifest Scan / RTO sync: cloud chunks are now fetched 25 at a time, 3 requests in parallel (new `get-many` op in api/scan.js and api/rto.js). 200 chunks: 24.8 s -> 0.7 s in a simulated 120 ms network. Old servers still work (automatic fallback to one-by-one).
- Scan upload chunk size 60 -> 200 records (fewer requests when pushing).
- Per-session scan counts and the log row numbers are computed in one pass instead of a loop per session / per row.
- DSR cloud download (View / load): parts are downloaded 4 in parallel.
- Upload: index.html, api/scan.js, api/rto.js

## v49 — Re-scans fixed + correct scan counts
- The same AWB read again inside the SAME scanning session is no longer saved as a re-scan (screen shows "Already scanned in this session", beep + voice). A re-scan is recorded only when the AWB was first scanned in another session / day / by another scanner.
- "Remove accidental repeat reads" (admin) now removes every re-scan that happened inside the same session as the AWB's first scan (use it once to clean the old data).
- Header line "N scans, M Please Ship" now counts unique AWBs only; re-scans are shown separately ("K re-scans"). Before, re-scans were included in N, so 6749 looked far bigger than 1243 Please Ship.
- Upload: index.html only.

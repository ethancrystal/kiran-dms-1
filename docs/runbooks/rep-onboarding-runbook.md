# Rep Onboarding & Field Team Runbook (P2-09)

> **Authority:** Derived from `docs/08-field-sales-and-rep-controls.md`, `docs/06-security-plan.md`, and `docs/16-project-completion-goal.md`.  
> **Target Audience:** Owner (MJ), Office Manager, Field Sales Appointees.  
> **Goal:** Scale the Karachi field sales team from 1 pilot rep to $\ge 3$ active reps who are productive in days and trustworthy by design.

---

## 1. Candidate Profiling & Selection Criteria

When hiring salaried sales reps for Karachi territories:
- **Territory Knowledge & Fluency:** Comfort navigating Karachi commercial and residential salon clusters (Karachi South/Clifton, Central/Gulshan, East/Tariq Road). Native/fluent in Urdu and Roman Urdu.
- **Honesty & Integrity Signals:** Verifiable references, CNIC copy, local residential guarantor, and clean police/character verification.
- **Technology Readiness:** Fluency with standard Android/iOS smartphones.
- **Role Alignment:** Willingness to adhere strictly to route discipline, daily shift check-ins, end-of-day handovers, and in-app order/receipt logging.
- **Compensation Structure:** Modest base salary + commission on delivered and invoiced order value (`D-31`, `D-38`) + bonus for new salons placing second paid orders (`FLD-03`).

---

## 2. The 7-Step Verified Onboarding Roadmap

Every newly recruited sales representative must complete the 7-step onboarding sequence recorded and signed in `public.rep_onboarding_milestone` (`FLD-04`):

```
Step 1: Profile & Identity (Owner/Manager + CNIC Encryption)
   │
Step 2: Device Registration & Manager Approval (SEC-03)
   │
Step 3: Territory & Route-Day Assignment (PIP-01, PIP-04)
   │
Step 4: Interactive In-App Training Checklist (FLD-04)
   │
Step 5: Starter Bag Stock Issuance (INV-03, CTL-05)
   │
Step 6: Shadowed Ride-Along Field Day (PIP-03)
   │
Step 7: 30-Day Probation & Daily Scorecard Review (FLD-02)
```

### Step 1: User Profile & Identity Creation (`FLD-01`)
1. **Initiation:** The Owner or Manager creates the representative account at AAL2 via `/office/people` or RPC `app.office_invite_rep`.
2. **Data Attributes:** Full Name, Phone Number, Emergency Contact, Guarantor Details, Default Commission Rate (bps), and Planned Start Date.
3. **Vault Identity Security:** CNIC number is stored encrypted using `control.encrypt_vault_field()` in `public.user_profile.cnic_encrypted` (`VLT-07`).
4. **Milestone Record:** Office logs Step 1 completion via `app.office_record_rep_onboarding_step(p_rep_id, 1, 'Profile & encrypted CNIC recorded', true)`.

### Step 2: Device Registration & Manager Approval (`SEC-03`)
1. **PWA Installation:** Representative navigates to the PWA URL on their designated mobile smartphone.
2. **First-Time Sign-In:** Authenticates via secure email one-time code (OTP).
3. **Device Fingerprint Binding:** The client generates and transmits a unique device identifier and model metadata.
4. **Manager Approval:** The Office Manager reviews pending device registrations under `/office/people` and calls `app.office_approve_device(p_device_id)` to authorise access.
5. **Milestone Record:** Step 2 is recorded with evidence of device approval.

### Step 3: Territory & Route-Day Assignment (`PIP-01`, `PIP-04`)
1. **Scoping:** Manager assigns one exclusive territory (e.g., Karachi South or Karachi Central) to the rep in `public.rep_territory`.
2. **Route Days:** Dedicated weekly route schedules (Mon–Sat) are configured for the territory's constituent areas (`public.area_route_day`).
3. **Milestone Record:** Step 3 is recorded with the territory identifier.

### Step 4: In-App Training Checklist (`FLD-04`)
The representative completes the guided in-app training module covering:
1. **Daily Check-In:** GPS location capture and shift opening.
2. **Map & Discovery:** Viewing territory pins, nearby prospect discovery, and adding unvisited salons.
3. **Visit Outcomes:** Recording standardized outcome codes (`order_taken`, `payment_collected`, `not_interested`, `closed`, `owner_absent`).
4. **New Order Details Card:** Taking customer requests (`D-30`, `D-34`) without direct rep pricing.
5. **Payment Collections & WhatsApp Receipts:** Recording cash vs bank transfers and verifying gapless WhatsApp/SMS receipt generation (`MSG-01`).
6. **Evening Handover:** Physical cash handover and manager co-acknowledgment (`CTL-03`).
7. **Ten Core Field Rules:** Signing the zero-paper-receipts and anti-fraud declaration (§4).

### Step 5: Starter Bag Stock Issuance (`INV-03`, `CTL-05`)
1. **Custody Issue:** Office Manager creates a stock transfer movement (`issue_to_rep`) from Central Warehouse to Rep Bag within the probation bag value limit (e.g., Rs. 50,000 / 5,000,000 paisa).
2. **Two-Party Acknowledgment:** The representative verifies physical product counts in-app and signs the custody transfer.
3. **Milestone Record:** Step 5 is marked completed with movement reference.

### Step 6: First Day Shadowed Ride-Along (`PIP-03`)
1. **Field Accompaniment:** Manager shadows the representative across their first live route.
2. **Seeded Route:** Route contains 5–8 established active salons and 5+ new prospect discovery targets.
3. **Evaluation:** Review of salon communication, sample presentation, order request capture, and check-in discipline.
4. **Milestone Record:** Manager certifies Step 6 completion.

### Step 7: 30-Day Probation & Daily Scorecard (`FLD-02`)
1. **Active Monitoring:** Representative operates under daily manager review using the live scorecard dashboard (`/office/scorecards`).
2. **Metrics Monitored:** Visits per day, productive visits rate, conversion rate, cash handover variance (must be 0), and customer dispute signals.
3. **Completion:** Upon successful completion of 30 days with 0 unexplained variances, the representative graduates to standard bag limit.

---

## 3. Ten Mandatory Rules Signed by Every Rep

1. **No paper receipts, ever.** Only official numbered receipts sent to the salon's registered WhatsApp/SMS (`MSG-01`) are valid.
2. **Record payment immediately on site.** GPS coordinates and server timestamps are verified (`CTL-02`).
3. **Cash is Kiran's from receipt.** All collected funds must be physically handed over at end of day (`CTL-03`).
4. **Bag stock is Kiran's.** Daily close must balance; shortfalls are deducted from commission and investigated.
5. **Prices come from the app.** Verbal discounts are strictly forbidden; any price deviation requires office approval (`CTL-07`).
6. **Only official company bank accounts.** Salons never pay into personal rep accounts or wallets (`CTL-13`).
7. **Every visit is logged with an outcome.** "Arrived" must be tapped on-site to be credited.
8. **Salon data stays in the app.** Copying customer lists or exporting contact numbers is strictly forbidden (`SEC-06`).
9. **One person, one device, one login.** Sharing credentials or devices triggers immediate suspension (`SEC-03`).
10. **Returns are quarantined, not resold.** Damaged or returned goods go into bag quarantine and are transferred back to the warehouse (`CTL-12`).

---

## 4. Offboarding Protocol (10-Minute Runbook, SEC-08)

When a representative departs or is terminated:
1. **Account Revocation:** Owner/Manager executes `/office/people` -> **Offboard**. All sessions, tokens, and device bindings are immediately revoked.
2. **Instant Snapshot:** Database captures outstanding cash in hand, bag stock on custody, active assigned orders, and open customer installments.
3. **Stock Custody Reversal:** Manager physically counts and receives remaining bag stock -> `return_to_warehouse` movement.
4. **Territory Reassignment:** Territory is re-linked to an active rep; routes auto-regenerate.
5. **Customer Advisory Broadcast:** Automated WhatsApp notification is dispatched to all salons in the territory introducing the new representative and reminding them that only system-issued digital receipts are valid.
6. **Final Settlement:** Commission statement is calculated against banked and delivered revenue, minus any verified inventory or cash shortfalls.
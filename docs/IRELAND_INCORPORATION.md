# Ireland Incorporation Pack — CLG for Yugal Savitri Seva

Initiation guide for registering the Irish entity: a **Company Limited by
Guarantee (CLG)**, followed by charity registration. Prepared 2026-07-03 from
current CRO / Charities Regulator guidance (sources at the bottom). This is a
working checklist, not legal advice — have an Irish solicitor or charity
formation agent review the constitution before filing.

## The two-step reality

1. **CRO incorporation** creates the company (weeks).
2. **Charities Regulator registration (RCN)** makes it lawful to fundraise —
   an organisation may NOT operate or fundraise as a charity in Ireland until
   it holds a Registered Charity Number. The website launch gates on step 2,
   not step 1.

## Step 0 — Decisions only you can make

| Decision | Requirement | Notes |
|---|---|---|
| Company name | Must be distinctive; CLGs normally end in "Company Limited by Guarantee" (exemption possible for charities) | Check availability in CORE search after creating your account (core.cro.ie). Prepare 2 alternates. |
| Directors / trustees | CRO minimum is 2, but **plan for 3+, majority unrelated to each other** — the Charities Regulator expects this of charity trustee boards and registration stalls without it. At least one director **EEA-resident** | If no EEA-resident director: a Section 137 insurance bond (~€25,000 cover, ~€2k cost) instead. An Irish co-director solves this cleanly. Recruit the third (unrelated) trustee now — it is the decision most founders discover late. |
| Company secretary | Required; may be one of the directors (but not a sole director) | Formation agents offer this as a service. |
| Registered office | A physical address **in Ireland** | Not a PO box. Agents provide registered-office service if you have no address yet. |
| Members | CLG has members (not shareholders); liability limited to a guarantee (min €1) | Directors are typically also the first members. |
| Charitable objects | The precise purposes (advancement of education, relief of poverty, community welfare — in Ireland and/or abroad) | These go in the constitution and must satisfy the Charities Act "charitable purpose + public benefit" test. Operating programmes in India is fine — public benefit need not be in Ireland. |

## Step 1 — Identity prerequisites (do these first; they're the slow part)

- Every director and the secretary must provide a **PPSN** on Form A1.
- No PPSN (e.g., living in India)? File **Form VIF** — a *notarised*,
  physically-signed identity declaration — to get an Identified Person Number
  (IPN/VIN) first. Budget 1–2 weeks including notarisation.

## Step 2 — Constitution

Use the **Charities Regulator's Model Constitution for CLGs** (on
charitiesregulator.ie) rather than a generic CLG constitution. It bakes in the
clauses the Regulator requires later:
- exclusively charitable main object(s),
- income & property applied solely to the objects; no distribution to members,
- unpaid directors (charity trustees) except permitted expenses,
- winding-up clause transferring surplus to a similar charity.

Skipping the model and fixing the constitution *after* incorporation means a
members' special resolution + CRO filing + Regulator approval — do it right
the first time.

## Step 3 — File with the CRO

1. Create an account at **core.cro.ie** (CORE portal).
2. Run the **name check**; reserve the name if desired (optional, €25).
3. Complete **Form A1** online: name, registered office, directors/secretary
   (with PPSN/VIN), consents, members' guarantee, constitution attached.
4. Fee: **€50** (online A1). Signature page(s) uploaded/posted per CORE flow.
5. Typical processing: ~5–10 working days for a standard CLG.

## Step 4 — Immediately after incorporation

| Task | Deadline / note |
|---|---|
| Register beneficial owners (RBO) | Within 5 months of incorporation |
| Revenue tax registration (eRegistration) | Before opening the bank account is smoothest |
| Irish bank / EMI account | Needed for Stripe payouts |
| First Annual Return (B1) | 6 months after incorporation (no accounts needed for the first one) — calendar it, late filing kills audit exemption |

## Step 5 — Charities Regulator application (the launch gate)

Apply via **charitiesregulator.ie** portal with: constitution, charitable
purpose statement, activity/finance plan, trustee details. Expect **several
months**. Only after the **RCN** issues may the site present the organisation
as a charity and fundraise. Then:
- put the RCN in the site footer (admin → Legal/Registration disclosure),
- flip the foreign-currency gate OFF (admin → Settings → Legal),
- set the donation-form tax note honestly: **no donor tax relief yet** —
  Revenue's Charitable Donation Scheme (CHY) eligibility generally requires
  ~2 years of operation after charitable tax exemption.

## Step 6 — Stripe live mode

Stripe Ireland KYC needs: CRO number, constitution, directors' IDs, bank
account. Do this after Step 4; the site is already wired for it (set live
keys + webhook secret in the deployment env).

## Cost & time summary

| Item | Cost | Time |
|---|---|---|
| CRO A1 filing | €50 | 5–10 working days |
| Form VIF notarisation (if needed) | notary fees | 1–2 weeks |
| Section 137 bond (only if no EEA director) | ~€2,000 / 2 yrs | days |
| Formation agent (optional, recommended) | ~€300–600 | handles all of the above |
| Charities Regulator | free | ~3–6 months |

**Critical path: identity docs → incorporation (~2–4 weeks) → charity
registration (~3–6 months). Start the Regulator application the day the CRO
cert issues.**

## What was NOT possible to do remotely

Account creation, name reservation, and filing require the founder's verified
identity, signatures, and payment — this pack ends where those begin.

## Sources
- CRO — Required Steps: https://cro.ie/registration/company/required-steps/
- CRO — Company Fees: https://cro.ie/publications/fees/company/
- CRO — Company Officers (EEA-resident director, s.137 bond): https://cro.ie/registration/company/incidental-obligations/company-officers/
- CRO — Form VIF / identity requirements: https://cro.ie/services-and-help/core/core-help/form-b1-identity-requirements/
- Charities Regulator — Registering a charity (+ model CLG constitution): https://www.charitiesregulator.ie/en/information-for-charities/registering-a-charity
- Citizens Information — Charities Regulatory Authority: https://www.citizensinformation.ie/en/government-in-ireland/charities/charities-regulatory-authority/

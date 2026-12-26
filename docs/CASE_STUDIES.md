# Field Case Studies

Three real consulting engagements, anonymized. **Company names, individual names,
and email addresses have been removed. Financial figures, ticket counts, record
counts, and category distributions are actual.** Used with permission for
educational purposes.

These engagements predate this open-source tool — they are the field experience
that motivated it. The tool does not recreate them.

> **The thesis:** Structured data tells you *what happened*. Unstructured text
> tells you *why*. Every enterprise system generates both — timestamps, amounts,
> stage changes, user IDs on one side; emails, Slack threads, tickets, notes, SOWs
> on the other. The gap between them is where fraud, waste, and dysfunction hide.

---

## Case 1 — Healthcare Company: NetSuite License Optimization

**Engagement:** ERP user license audit
**Environment:** 289-user NetSuite

Automated license classification found **$103,896 in annual savings** — a **14.4×
ROI** with a **0.8-month payback period**.

| Metric | Value |
|---|---|
| Total users | 289 |
| Eliminable licenses | 69 |
| Annual savings identified | $103,896 |
| Payback period | 0.8 months |

**Savings by category**

| Category | Annual savings |
|---|---|
| Dormant full-access (8 users, no login 90+ days) | $46,464 |
| Departed-employee Center licenses (est. 53) | $31,800 |
| Approval-only users (4, replaceable with SuiteFlow) | $23,232 |
| Deprecated integrations (est. 4 of 8) | $2,400 |

**Structured data vs. what we found**

- **Structured:** the NetSuite user list shows 289 active users with assigned roles. Looks clean.
- **Unstructured signals:** login timestamps reveal 8 full-access users ($5,808/yr each) with no login in 90+ days. Cross-referencing HR termination dates shows ~53 Employee Center licenses still consumed by departed employees. 4 users' entire activity is clicking "Approve" on purchase orders — replaceable by a no-cost email workflow.
- **The gap:** $103,896/year in waste invisible to anyone reading the user list alone.

---

## Case 2 — Manufacturer: Help-Desk Ticket Review

**Engagement:** NetSuite implementation and support
**Context:** a manufacturer in the middle of a large organizational change. Structured
data showed normal operations. **2,525 help-desk tickets told a different story.**

| Metric | Value |
|---|---|
| Help-desk tickets | 2,525 |
| Categories | 11 |
| Uncategorized | 38% |
| Employee records | 3,992 |
| Inventory items | 1,423 |

**Ticket category distribution:** Uncategorized 956 · Finance 469 · Access 257 ·
Procurement 215 · Inventory 119 · Manufacturing 107 · Warehouse 103 ·
Cost Accounting 84 · Quality 77 · Order Mgmt 66.

**What the ticket text revealed (real tickets):**

- **Data integrity —** *"How did 20413 turn into 20433?"* Both items exist in the structured data. Only the ticket shows that someone didn't trust an item number and couldn't explain it.
- **System workarounds —** *"Explore creating dummy transactions for MRP."* Someone wanted to work around MRP limits. The ticket doesn't say whether it was done. If it was, those transactions look like any other in the structured data.
- **Escalation culture —** repeated *"URGENT"* tickets for routine vendor payments. Payments posted on time, so the pressure is invisible in transaction data.
- **Onboarding load —** 257 *"Request for NetSuite Access"* tickets, 10% of all tickets.

**The contrast:** ERP data showed 3,992 employee records, 1,044 active customers, 1,423
items, 307 BOMs, 465 GL accounts, 5,035 bin locations — *status: operational*.
The ticket text showed a planned workaround, an item number nobody could explain, a
team too busy to sort 38% of its tickets, and routine work marked "URGENT".

---

## Case 3 — Hardware Manufacturer: Reading the Fields Next to the Status

**Engagement:** ERP data review
**Context:** a fast-growing hardware manufacturer. **3M+ rows** exported from its ERP.

| Metric | Value |
|---|---|
| CSV rows analyzed | 3M+ |
| Sales orders | 102K |
| Return line items | 97K |
| Customer deductions | 7,610 |
| Customer accounts with at least one return | 312 of 1,090 reviewed (28.6%) |

**What the fields next to the status showed:**

- **Credit holds:** the sales order header carries both a "Customer On Credit Hold" flag and a "Shipment Hold Released by Finance" field. Read together, they show orders that shipped to customers flagged for credit risk after finance released the hold. A release can be the right decision. Neither field says why it was made.
- **Returns:** the 97K return line items fall into six types (Open Box, Closed Box, Destroyed in Field, Stock Rotation, Warranty, Error Shipment). A type is a bucket, not a cause. The 28.6% is the share of reviewed customer accounts with at least one return. It is not a return rate for products or orders.
- **Approval routing:** 7,610 customer deductions went through "Next Approver" and "Set Rerouted Next Approver" fields. A field for rerouting suggests that the normal route often did not work.

**The contrast:** the status fields said orders were shipped, invoiced and cleared. The
fields next to them showed released credit holds, returns without a cause, and approvals
that had to be rerouted. The reasons were somewhere else.

---

## Why this matters for the tool

The findings above shaped the kinds of conflict this repository describes:

| Field finding | Kind of conflict |
|---|---|
| Licenses of dormant or departed users | Access that outlives its reason |
| Dummy transactions planned for MRP | Records that do not reflect a real event (reality gap) |
| Shipped after a released credit hold | `POLICY_OVERRIDE` / `APPROVAL_BYPASS` |
| Approvals that had to be rerouted | Deviation from the expected process |

These are kinds of conflict, not finished detectors. The tool does not yet read user
logins, credit status or approval routing from an export. See
[Known Gaps](../README.md#known-gaps) for what each check covers today.

The synthetic demo in [`demo/`](../demo/) shows a timing check between Salesforce and SAP
on made-up data, with no access to a real system.

# Documentation Mapping Cleanup Report

**Generated:** January 15, 2026  
**Source:** Updated documents matrix.xlsx  
**Total Documents:** 88 (39 Use Cases + 49 Interface Agreements)  
**Total SOW Mappings:** 316 across 47 releases

---

## Executive Summary

### Critical Statistics
- **65 documents (74%)** have ZERO SOW mappings
- **32 Interface Agreements (65%)** need confirmation
- **57 documents** missing dates or notes
- **46 empty rows** in mapping sheet need cleanup

### Priority Actions Required
1. **Immediate:** Review 18 "Obsolete?" Interface Agreements
2. **High:** Verify 16 Active unmapped documents - add mappings or archive
3. **Medium:** Resolve 14 "Confirmation needed" IAs with existing mappings
4. **Low:** Fill in missing metadata (dates, notes)

---

## 1. Unmapped Documents (65 Total)

Documents with **ZERO SOW references** in the mapping matrix.

### 1.1 Active Documents - No Mappings (16) 🔴 HIGH PRIORITY

These are marked "Active" but have no SOW mappings. Either add mappings or change status.

| Document Name | Type | Status | Last Update | Notes |
|---------------|------|--------|-------------|-------|
| Care - Deactivate Subscription | FS | Active | 2024-09-11 | No mappings despite being active |
| Order Function and Maintenance | FS | Active | 2016-12-16 | Very old, likely obsolete |
| Product Catalogue Maintenance | FS | Active | 2013-12-17 | 2013 doc still active? |
| Product Catalogue | FS | Active | 2016-02-26 | Likely superseded |
| Service Centre | FS | Active | 2019-07-26 | 5 years old, no mappings |
| Billing Group And Bills - Web Services Interface | FS | Active | Missing | No update date |
| HUB GUI (User Roles and Responsibilities) | FS | Active | 2019-03-01 | Could be internal only |
| Invoice Rules | FS | Active | 2019-01-29 | 5 years old |
| Provision/Removal Of Temporary Credit | FS | Active | 2017-09-08 | 7 years old |
| Report Suite | FS | Active | 2018-03-06 | Generic, needs review |
| Tariff Maintenance | FS | Active | 2017-04-03 | 7+ years old |
| Corporate CRM Application | IA | Active | Missing | No date or mappings |
| HUB to OneStop POS Reporting Interface | IA | Active | 2016-07-21 | 8 years old |
| Provisioning Interface to 3UK (SFDC) | IA | Active | Missing | No date or mappings |
| ZenDesk to CX Interface Agreement | IA | Active | 2019-07-24 | 5 years old |
| Zendesk to IAM Interface Agreement | IA | Active | 2021-06-17 | 3 years old, why no SOWs? |

**Recommended Actions:**
- Review each document with business owners
- Add SOW mappings if actively maintained
- Change status to "Obsolete" or "Internal Reference" if not SOW-driven
- Archive documents older than 3 years with no recent updates

---

### 1.2 Confirmation Needed - No Mappings (33) 🟡 MEDIUM PRIORITY

Documents needing status confirmation that also have no SOW mappings.

#### Likely Obsolete (18)
These are marked "Obsolete?" and have no mappings - strong candidates for archival.

| Document Name | Type | Last Update | Confidence |
|---------------|------|-------------|------------|
| GO INSPIRE - HUBSOW-1219 Porting | IA | 2019-05-23 | Low |
| IRESS EZ - IDM Interface Agreement | IA | 2016-06-02 | Low |
| IVR to HUB interface v1.1 | IA | 2020-11-27 | Low |
| IVR to HUB Interface v1 | IA | Missing | Low |
| Oempro Email Distribution | IA | 2017-08-03 | Low |
| OneStop Integration Interface | IA | Missing | Low |
| SMS interface | IA | Missing | Low |
| TM Bulk (OneStop) SMS Outbound IA | IA | Missing | Low |
| VectorEmail | IA | 2011-05-13 | Low |
| Care - View Customer History | FS | 2017-04-28 | Low |
| Customer Data Export Utilities | FS | 2020-05-21 | Low |
| Dunning | FS | Missing | Low |
| Payment - Direct Debit Processing | FS | Missing | Low |
| Rostering | FS | 2018-03-06 | Low |
| Stock Control | FS | 2013-12-17 | Low |
| Subscription | FS | Missing | Low |
| Termination | FS | Missing | Low |
| Workflow Administration | FS | 2018-03-06 | Low |

**Recommended Actions:**
- Confirm these are obsolete
- Update status to "Obsolete" 
- Archive from active documentation

#### Needs Status Review (15)

| Document Name | Type | Last Update | Confidence | Notes |
|---------------|------|-------------|------------|-------|
| Credit Class & Credit Limit | FS | 2017-07-31 | Medium | 7 years old |
| Supplier Payment | FS | Missing | Low | No date |
| VPN Provision | FS | 2020-05-21 | Low | 4 years old |
| Web service interface - Bill Ready Notification | FS | 2020-07-17 | Low | 4 years old |
| Acxiom Interface Agreement | IA | Missing | Low | No date |
| Apax | IA | 2018-01-17 | Low | 6 years old |
| Cisco to HUB Interface | IA | Missing | Low | No date |
| Customer Data Delivery Interface | IA | 2018-03-06 | Low | 6 years old |
| HUB to IDM Interface Agreement | IA | 2016-05-05 | Low | 8 years old |
| NetRegistry Interface | IA | Missing | Low | No date |
| OneStop Integration TM (old) | IA | 2016-08-11 | Low | 8 years old, marked "old" |
| TM Bulk (OneStop) SMS Inbound IA | IA | Missing | Low | No date |
| TM to Care Interface Agreement | IA | Missing | Low | No date |
| Web Services Inventory | IA | 2018-03-06 | Low | 6 years old |
| Zuora to Hansen Interface Agreement | IA | Missing | Low | No date |

**Recommended Actions:**
- Contact document owners
- Verify if still relevant to current systems
- Update status accordingly

---

### 1.3 Internal Reference Only - No Mappings (7) ℹ️ INFO

These are correctly marked as internal - no action needed unless they should be active.

| Document Name | Type | Last Update |
|---------------|------|-------------|
| Billing Services v2 | FS | 2018-05-09 |
| Care - Modify Subscription | FS | 2020-05-21 |
| Invoicing Process | FS | 2019-02-12 |
| Care - View Customer | FS | Missing |
| E2E Test | FS | Missing |
| Job Status | FS | Missing |
| Payment Token | FS | 2016-07-21 |

**Note:** These don't need SOW mappings if truly internal reference only.

---

### 1.4 Confirmed Obsolete - No Mappings (8) ✅ EXPECTED

These are correctly marked obsolete - archive when ready.

| Document Name | Type | Last Update |
|---------------|------|-------------|
| Account Create (was TMHUBUC002 Account Profile) | FS | 2018-03-06 |
| Customer Payments | FS | 2019-01-09 |
| Inventory Modification | FS | 2020-05-21 |
| Merchant Interface | FS | 2018-03-06 |
| TM2HUB Replacement Sim Provisioning Flow | FS | 2019-03-08 |
| Web service interface - External Payments | FS | 2020-05-21 |
| GO INSPIRE - Additional Treatment for Porting | IA | 2019-05-23 |
| Porting Interface Agreement - Phase 2 | IA | 2019-03-19 |

---

### 1.5 Legacy/Superseded - No Mappings (1) ✅ EXPECTED

| Document Name | Type | Last Update |
|---------------|------|-------------|
| Care - Pause/Resume Subscription | FS | 2020-05-21 |

---

## 2. Interface Agreements Needing Confirmation (32)

### 2.1 High Priority - Marked "Obsolete?" (18) 🔴

Same 18 IAs from section 1.2 - these need immediate owner review to confirm obsolescence.

**Critical:** Several of these relate to legacy systems (IVR, OneStop, IDM, IRESS) that may no longer be in use.

### 2.2 Medium Priority - Needs Review (14) 🟡

These need status confirmation but weren't explicitly marked "Obsolete?"

All 14 IAs from section 1.2 "Needs Status Review"

---

## 3. Documents with Missing Data (57)

### 3.1 Missing Last Update Date (10)

**Functional Specs/Use Cases (7):**
1. Billing Group And Bills - Web Services Interface
2. Dunning
3. Payment - Direct Debit Processing
4. Subscription
5. Supplier Payment
6. Termination
7. Care - View Customer

**Interface Agreements (3):**
1. Corporate CRM Application
2. IVR to HUB Interface v1
3. Provisioning Interface to 3UK (SFDC)

**Action:** Add last update dates to help determine currency

---

### 3.2 Missing Notes (47)

**Functional Specs/Use Cases (17):**
1. Care - Deactivate Subscription
2. Care - Modify Subscription
3. Care - Pause/Resume Subscription
4. Care - View Customer
5. Care - View Customer History
6. Credit Class & Credit Limit
7. Dunning
8. E2E Test
9. Inventory Modification
10. Job Status
11. Payment - Direct Debit Processing
12. Payment Token
13. Product Catalogue
14. Subscription
15. Supplier Payment
16. Termination
17. Workflow Administration

**Interface Agreements (30):**
1. Acxiom Interface Agreement
2. Cisco to HUB Interface
3. Corporate CRM Application
4. Customer Data Delivery Interface
5. GO INSPIRE - Additional Treatment for Porting
6. GO INSPIRE - HUBSOW-1219 Porting
7. HUB to IDM Interface Agreement
8. IRESS EZ - IDM Interface Agreement
9. IVR to HUB Interface v1
10. NetRegistry Interface
11. Oempro Email Distribution
12. OneStop Integration Interface
13. OneStop Integration TM (old)
14. Porting Interface Agreement - Phase 2
15. Provisioning Interface to 3UK (SFDC)
16. SMS interface
17. TM Bulk (OneStop) SMS Inbound IA
18. TM Bulk (OneStop) SMS Outbound IA
19. TM to Care Interface Agreement
20. VectorEmail
21. Web Services Inventory
22. Zuora to Hansen Interface Agreement
23. Apax
24. HUB to OneStop POS Reporting Interface
25. IVR to HUB interface v1.1
26. ZenDesk to CX Interface Agreement
27. Zendesk to IAM Interface Agreement
28. GO INSPIRE - Treatment for Order Accepted Notification
29. GO INSPIRE - Treatment for Order Completed Notification
30. GO INSPIRE - Treatment for Porting Notification

**Action:** Add context notes explaining purpose, status, or supersession

---

## 4. Documents WITH Mappings Needing Attention

These have SOW references but still need status confirmation:

| Document Name | SOW Count | Status | Issue |
|---------------|-----------|--------|-------|
| Refill Engine and Setting Caps | 26 | Confirmation needed | High usage, needs review |
| Payment - Credit Card Processing | 25 | Confirmation needed | High usage, should be Active |
| Bill Ready Notification | 25 | Confirmation needed | High usage, needs review |
| External Payments | 25 | Confirmation needed | High usage, needs review |
| GO INSPIRE - Treatment for Order Completed Notification | 21 | Confirmation needed | Missing notes |
| GO INSPIRE - Treatment for Porting Notification | 19 | Confirmation needed | Missing notes |
| GO INSPIRE - Treatment for Order Accepted Notification | 17 | Confirmation needed | Missing notes |
| Customer Billing | 56 | Active | **Missing notes** despite highest usage |

**Recommended Actions:**
- Documents with 15+ SOW refs should be marked "Active" not "Confirmation needed"
- Add notes to Customer Billing explaining its central role

---

## 5. Recommended Action Plan

### ✅ Phase 1: Immediate (This Week)

**Goal:** Resolve critical ambiguity

1. **Confirm 18 "Obsolete?" IAs** (Section 2.1)
   - Send list to IA owners
   - Mark confirmed obsolete
   - Archive from active docs

2. **Review 16 Active Unmapped Documents** (Section 1.1)
   - Determine if truly active
   - Add SOW mappings or change status
   - Focus on docs >3 years old first

3. **Promote high-usage "Confirmation needed" to Active** (Section 4)
   - Documents with 15+ SOW refs should be Active
   - Quick wins: Payment, Billing, GO INSPIRE suite

---

### ✅ Phase 2: Short Term (Next 2 Weeks)

**Goal:** Clean up data quality

1. **Fill missing dates** (Section 3.1) - 10 documents
2. **Add notes to high-priority docs** - Start with Customer Billing and Active docs
3. **Review 15 "Needs Status Review" IAs** (Section 1.2)
4. **Remove 46 empty rows** from mapping sheet

---

### ✅ Phase 3: Medium Term (Next Month)

**Goal:** Establish maintenance process

1. **Fill remaining 30 IA notes** (Section 3.2)
2. **Establish review cadence** - Quarterly document review
3. **Create archival process** - Move obsolete docs to archive sheet
4. **Add ownership assignments** - Every doc needs a designated owner
5. **Implement validation rules** - Prevent future data gaps

---

## 6. Quick Wins

These actions will dramatically improve data quality with minimal effort:

1. ✅ **Mark 7 high-usage docs as Active** (currently "Confirmation needed")
2. ✅ **Archive 8 confirmed obsolete docs** (Section 1.4)
3. ✅ **Add notes to Customer Billing** (most referenced, no notes)
4. ✅ **Delete 46 empty rows** in mapping sheet
5. ✅ **Fill 10 missing update dates** (Section 3.1)

**Estimated Time:** 2-3 hours  
**Impact:** Reduces issues from 162 items to ~100

---

## 7. Document Owner Assignments Needed

The following documents have high SOW counts but unclear ownership:

| Document | SOW Count | Current Owner | Action Needed |
|----------|-----------|---------------|---------------|
| Customer Billing | 56 | Unknown | Assign owner, add notes |
| Refill Engine and Setting Caps | 26 | Unknown | Confirm status, assign owner |
| Payment - Credit Card Processing | 25 | Unknown | Confirm active, assign owner |
| Bill Ready Notification | 25 | Unknown | Confirm status, assign owner |
| External Payments | 25 | Unknown | Confirm status, assign owner |

---

## 8. System Cleanup Summary

| Category | Count | Action Required |
|----------|-------|-----------------|
| Unmapped Active Docs | 16 | Add mappings or archive |
| Obsolete? IAs | 18 | Confirm and archive |
| Needs Status Review | 14 | Owner review required |
| Missing Dates | 10 | Add update dates |
| Missing Notes | 47 | Add context/purpose |
| Empty Rows | 46 | Delete from sheet |
| High-usage docs needing confirmation | 7 | Mark as Active |
| **TOTAL ISSUES** | **158** | |

---

## Next Steps

1. **Review this report** with documentation owners
2. **Prioritize** based on business impact
3. **Assign owners** to each cleanup task
4. **Schedule** cleanup sprint (suggest 1-2 weeks)
5. **Re-run analysis** after cleanup to verify improvements
6. **Convert to JSON** for @docs agent once data is clean

**Questions or need clarification?** Review sections marked 🔴 (High Priority) first.

---

*End of Report*

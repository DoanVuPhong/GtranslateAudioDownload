# eSIM Discovery Services — Domain Context

This folder contains domain context for the eSIM Discovery Services domain.

**How to use:** Load [esim-overview.md](esim-overview.md) first to understand shared concepts, the DS distributor model, and the Await Install Event lifecycle. Then load the area file relevant to your story.

---

## Files in this folder

| Area | File |
|------|------|
| Overview — DS distributor concept, eSIM types, shared invariants, full lifecycle | [esim-overview.md](esim-overview.md) |
| OWS Ordering — 5 eSIM order scenarios, IMEI acquisition, validations, SIM type assignment | [esim-ordering.md](esim-ordering.md) |
| External APIs — device-details API (IMEI→EID) and dispatch-esim API (EID→ICCID) | [esim-dispatch-apis.md](esim-dispatch-apis.md) |
| eSIM Notifications API — INSTALLED and CONFIRM_FAIL events, Await Install Event Task lifecycle | [esim-notifications.md](esim-notifications.md) |
| Service Orders — Dispatch eSIM wizard, Cancel eSIM API, deactivation and replacement integration | [esim-service-orders.md](esim-service-orders.md) |

# Test Step Library — Review & Audit Checklist

> Use this when **reviewing, refactoring, or auditing** a Test Step Library.
> For writing guidance, use [test-step-library-writing.md](test-step-library-writing.md).

---

## 1. Scope & Intent

- [ ] File header states it is a reference, not a checklist or test case template
- [ ] File does not decide pass or fail
- [ ] Steps are not framed as mandatory test assertions

---

## 2. Preconditions

For **each precondition**, ask:

- [ ] Does it change system behavior?
- [ ] Does it introduce a workflow branch?
- [ ] Is it an edge or negative case?
- [ ] Is it an environment constraint not implied by the action?

❌ Remove if none of the above apply — it is a tautology precondition.

---

## 3. Step Granularity

For **each step**, ask:

- [ ] Does it produce a system interaction, observable effect, or branching point?
- [ ] Is there something QA can observe separately (via UI, API, Dynatrace, CARE)?
- [ ] Would removing this step prevent the test from being executed?

❌ Merge or remove if it only describes tester preparation (e.g. "Prepare payload").

---

## 4. Workflow State

For **each group of steps**, ask:

- [ ] Does each step correspond to a system state change?
- [ ] Or is the file listing tester actions instead of system transitions?

❌ Consolidate if multiple steps reflect the same system state with no new observable.

---

## 5. Step Title Wording

- [ ] Titles use neutral verbs (`Check`, `Submit`, `Upload`, `Navigate`)
- [ ] No scenario names or customer cohort names in titles
- [ ] No Jira IDs or story references in step IDs or titles

---

## 6. Observation Content

- [ ] `Observed state:` used for data / status / records
- [ ] `Observed activity:` used for events / requests / jobs / calls
- [ ] No mixing of state and activity under the wrong marker
- [ ] Both markers present where the step produces both types of output

---

## 7. Expectation Language (T-11)

Run: `Select-String -Pattern "As expected|==>"` and confirm:

- [ ] Zero `==> As expected` occurrences
- [ ] Zero `As expected` inline
- [ ] No `Verify` in step titles (use `Check`)
- [ ] No `successfully` used as a verdict

---

## 8. Technical Boundaries

- [ ] No inline payload field detail (moved to Technical Artifact reference)
- [ ] No embedded SQL in step bodies (use `🔗 SQL Template:` reference)
- [ ] No shell script paths or PL/SQL procedure names in step titles

---

## 9. Naming

- [ ] File title uses `Test Step Library — <Domain or Capability Name>` format (Rule TS-NAM-02)
- [ ] No story ID or Work Stream ID permanently embedded in file title

---

## 10. Red Flags

A step is a candidate for removal or rewrite if any of the following are true:

- [ ] Title names a specific customer cohort or scenario (e.g. "After NEW order for New 3 customer")
- [ ] Step ID or title contains a story reference or Jira ID
- [ ] Embeds endpoint URLs or payload field names inline (should be a Technical Artifact reference)
- [ ] Step can only be used by one test case
- [ ] Step reads like a narrative or timeline rather than a reusable pattern

---

## 11. Validation Summary

Before approving a Step Library for use:

- [ ] Every step is reusable across multiple test cases
- [ ] No step reads like an end-to-end narrative
- [ ] No step contains domain explanation or business rationale
- [ ] No step embeds payload or schema detail directly
- [ ] Steps complement (not replace) Domain Context §5
- [ ] All pattern IDs are scenario-neutral

---

## Final Check

> Ask: "Can someone copy this file into a Test Case and end up testing too much?"
>
> - ✅ No → Approved
> - ❌ Yes → Reduce detail

---

> **One-liner to remember:**
> Writing Reference creates what is right.
> Review Checklist removes what is excess.

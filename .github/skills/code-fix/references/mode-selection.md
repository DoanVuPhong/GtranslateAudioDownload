# Mode Selection

Use the `vscode_askQuestions` tool at the start of the fixing workflow to let the user pick a mode.

## Question Format

Ask a single question titled "Fix Mode" with these options:

- **Autonomous (Recommended)** — Auto-approve if quality high, only ask when stuck
- **Human-in-the-loop** — Pause for approval at each major step
- **Quick fix** — Fast diagnose-fix-review cycle for simple issues

(Single-select.)

## Mode Recommendations

| Issue Type | Recommended Mode |
|------------|------------------|
| Type errors, lint errors | Quick |
| Single file bugs | Quick or Autonomous |
| Multi-file, unclear root cause | Autonomous |
| Production/critical code | Human-in-the-loop |
| System-wide/architecture | Human-in-the-loop |
| Security vulnerabilities | Human-in-the-loop |

## Skip Mode Selection When

- Issue is clearly trivial (type error keyword detected) → default Quick
- User explicitly specified mode in prompt
- Previous context already established mode

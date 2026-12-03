# Commit Message Standards

## Format

**Structure:** `type(scope): [HTM-XXXX] description`

**Components:**
- `type`: Commit type (see list below)
- `scope`: Area or component being changed (e.g. `auth`, `db`, `api`)
- `HTM-XXXX`: The Jira ticket ID (must match current branch ticket)
- `description`: A concise summary of the change

## Types (priority order)
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation only
- `style`: Formatting (no logic change)
- `refactor`: Restructure without behavior change
- `test`: Tests
- `chore`: Maintenance, deps, config
- `perf`: Performance
- `build`: Build system
- `ci`: CI/CD

## Rules

- **<72 characters** (not 70, not 80)
- **Present tense, imperative mood** ("add feature" not "added feature")
- **No period at end**
- **Focus on WHAT changed, not HOW** it was implemented
- **Be concise but descriptive** - anyone should understand the change

## CRITICAL - NEVER include AI attribution

❌ **Forbidden:**
- "🤖 Generated with [Claude Code]"
- "Co-Authored-By: Claude <noreply@anthropic.com>"
- "AI-assisted commit"
- Any AI tool attribution, signature, or reference

## Examples

**Good:**
- `feat(auth): [HTM-1234] add user login validation`
- `fix(db): [HTM-9988] resolve timeout in database queries`
- `docs(install): [HTM-1122] update document for installation instructions`
- `style(utils): [HTM-3344] simplify date formatting logic`

**Bad:**
- ❌ `Updated some files` (missing type, scope, and ID)
- ❌ `feat(auth): added user login validation` (missing Jira ID)
- ❌ `HTM-1234: fixed` (missing type, scope, and not descriptive)
- ❌ `HTM-1234: This commit adds user login validation feature` (missing type, scope, too verbose)

## Why Clean Commits Matter

- **Git history persists** across Claude Code sessions
- **Future agents use `git log`** to understand project evolution
- **Commit messages become project documentation** for the team
- **Clean history = better context** for all future work
- **Professional standard** - treat commits as permanent record

## Split Commit Examples

**Example 1 - Mixed types (should split):**
```
Files: package.json, src/auth.ts, README.md
Split into:
1. chore(deps): [HTM-1234] update axios to 1.6.0
2. feat(auth): [HTM-1234] add JWT validation
3. docs(auth): [HTM-1234] update authentication guide
```

**Example 2 - Multiple scopes (should split):**
```
Files: src/auth/login.ts, src/payments/stripe.ts, src/users/profile.ts
Split into:
1. feat(auth): [HTM-1111] add login rate limiting
2. feat(payments): [HTM-1111] integrate Stripe checkout
3. feat(users): [HTM-1111] add profile editing
```

**Example 3 - Related files (keep single):**
```
Files: src/auth/login.ts, src/auth/logout.ts, src/auth/middleware.ts
Single commit: feat(auth): [HTM-1234] implement session management
```

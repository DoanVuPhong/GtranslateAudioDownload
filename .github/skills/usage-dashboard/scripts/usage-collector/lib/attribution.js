'use strict';

/**
 * attribution.js
 *
 * Pure request -> { agent, skills[], spec, phases[] } attribution. No I/O, no mutation —
 * everything here reads only fields Phase 1 already retained on the (privacy-stripped)
 * request object.
 *
 * Spec sources: the team keeps spec-like folders in several layouts, so spec attribution is
 * driven by a list of sources (config.json `specSources`, or `defaultSpecSources()` when
 * unset). Each source is `{ match, kind, label?, idPattern? }`:
 *   - `match`  — a path fragment matched at a `/` segment boundary in each decoded file URI
 *                (e.g. `ccb-hu-tm-specs/specs/`, or just `specs/` for a root-level folder in
 *                any repo).
 *   - `kind`   — `folder`: the spec id is the first path segment after `match`
 *                (`…/specs/<slug>/…`). `file`: the spec id comes from a `.md` file name under
 *                `match` (any nesting depth) — for flat layouts like `estimates/CHSOW-113-estimate.md`.
 *   - `label`  — optional prefix for the emitted spec key (`testing-spec/HTM-35021`), so
 *                same-named ids from different categories never merge. Unlabeled sources emit
 *                the bare id — dev specs keep their historical ledger keys.
 *   - `idPattern` — `file` kind only: a regex applied to the file's basename; capture group 1
 *                (or the whole match) becomes the id, grouping many files under one ticket
 *                (`CHSOW-139-*.md` -> `CHSOW-139`). No match, or an invalid pattern, falls
 *                back to the full basename.
 * URIs under `.github/`, `.claude/`, or `node_modules/` never produce spec/phase attribution
 * (`SPEC_PATH_EXCLUDE_PATTERN`) — skill packages and dependency trees contain `specs/`-shaped
 * paths that are not team spec work.
 *
 * Phases: spec folders carry per-phase markdown in two historical layouts —
 * `specs/<slug>/phase-NN-name.md` (flat) and `specs/<slug>/phases/phase-NN-name.md`
 * (nested). Both are captured, for every `folder`-kind source. Each phase is stored as the
 * composite `"<specKey>/<phase>"` (label included when the source has one) so identical phase
 * names in different specs never collide; a request can reference several phases (a Set, like
 * skills), independent of the single first-match `spec` field.
 *
 * Injection defense: `invocationMessage` (and any other tool-invocation text) is model
 * generated and indirectly influenced by untrusted content (file paths, skill names chosen
 * by whatever the assistant read). Every regex-captured name — agent, skill, spec — is run
 * through `sanitizeName()` before it can be returned; anything that doesn't match the
 * allowlist is discarded and that dimension is reported as unattributed. Raw captures never
 * reach the caller.
 *
 * See plans/reports/researcher-260812-1707-chat-journal-schema-verification-report.md
 * §Q2/Q4/Q5 for the exact journal key-paths this module reads.
 */

const NAME_ALLOWLIST = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,63}$/;
const BUILTIN_AGENT = 'copilot-builtin';

// `file:///...` tokens embedded in tool-invocation JSON text (invocationMessage markdown
// links, toolSpecificData paths, etc). Percent-encoded; decoded before pattern matching.
const FILE_URI_TOKEN_PATTERN = /file:\/\/\/[^\s"'()<>]+/g;

const SKILL_URI_PATTERNS = [
  /(?:\.github|\.claude)\/skills\/([^/]+)\//,
  /skills\/([^/]+)\/SKILL\.md/i,
];
const SKILL_MESSAGE_PATTERN = /Reading skill `([^`]+)`/g;

// VS Code-builtin skill paths (e.g. resources/app/extensions/copilot/assets/prompts/skills/...)
// are excluded from skill attribution by default — they are not project/user skills.
const BUILTIN_SKILL_PATH_PATTERN = /resources\/app\/extensions\//;

const DEFAULT_SPEC_REPO_MARKER = 'ccb-hu-tm-specs';

// Never attribute spec/phase work to paths inside skill packages or dependency trees — the
// generic `specs/` source would otherwise match e.g. `.github/skills/<x>/specs/…`.
const SPEC_PATH_EXCLUDE_PATTERN = /(?:^|\/)(?:\.github|\.claude|node_modules)\//;

const PHASE_FILE_SEGMENT = '(?:phases/)?(phase-[0-9]+[A-Za-z0-9._-]*)\\.md';

/** Allowlist-sanitize a captured name. Returns the trimmed name, or null if it fails the gate. */
function sanitizeName(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!NAME_ALLOWLIST.test(trimmed)) return null;
  return trimmed;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Best-effort extraction of a usable string form from a (possibly VS Code URI-object) value. */
function uriToString(uri) {
  if (typeof uri === 'string') return uri;
  if (uri && typeof uri === 'object') {
    if (typeof uri.external === 'string') return uri.external;
    if (typeof uri.fsPath === 'string') return uri.fsPath;
    if (typeof uri.path === 'string') return uri.path;
  }
  return null;
}

function safeDecode(str) {
  try {
    return decodeURIComponent(str);
  } catch (_err) {
    return str; // malformed % sequence — fall back to the raw (still-encoded) text
  }
}

/**
 * Resolve the custom-agent attribution for a request.
 * Order: `modeInfo.modeInstructions.name` -> basename of `modeInfo.modeInstructions.uri`
 * minus `.agent.md` -> `copilot-builtin` (no modeInstructions, or `isBuiltin: true`).
 * @param {object} request
 * @returns {string}
 */
function resolveAgent(request) {
  const modeInfo = request && typeof request === 'object' ? request.modeInfo : null;
  if (!modeInfo || typeof modeInfo !== 'object' || modeInfo.isBuiltin === true) return BUILTIN_AGENT;

  const modeInstructions = modeInfo.modeInstructions;
  if (!modeInstructions || typeof modeInstructions !== 'object') return BUILTIN_AGENT;

  const named = sanitizeName(modeInstructions.name);
  if (named) return named;

  const uriString = uriToString(modeInstructions.uri);
  if (uriString) {
    const decoded = safeDecode(uriString);
    const lastSegment = decoded.split(/[\\/]/).pop() || '';
    const base = lastSegment.replace(/\.agent\.md$/i, '');
    const sanitized = sanitizeName(base);
    if (sanitized) return sanitized;
  }

  return BUILTIN_AGENT;
}

/**
 * The built-in spec source list, derived from the spec repo marker — covers every layout the
 * team actually uses without any per-machine config edit:
 *   `<marker>/specs/<slug>/`           dev specs (bare slug — matches historical ledger keys)
 *   `<marker>/testing-spec/<ticket>/`  QA folders        -> `testing-spec/<ticket>`
 *   `<marker>/ia/<ticket>/`            IA folders        -> `ia/<ticket>`
 *   `<marker>/estimates/*.md`          BA estimate files -> `estimates/<TICKET-NN>` (grouped
 *                                      by ticket prefix; non-conforming names keep the basename)
 *   `specs/<slug>/`                    root-level specs folder in any repo (bare slug)
 * Override with config.json's `specSources` when a team's layout differs.
 * @param {string} [marker]
 * @returns {{ match: string, kind: string, label?: string, idPattern?: string }[]}
 */
function defaultSpecSources(marker) {
  const m = typeof marker === 'string' && marker ? marker : DEFAULT_SPEC_REPO_MARKER;
  return [
    { match: `${m}/specs/`, kind: 'folder' },
    { match: `${m}/testing-spec/`, kind: 'folder', label: 'testing-spec' },
    { match: `${m}/ia/`, kind: 'folder', label: 'ia' },
    { match: `${m}/estimates/`, kind: 'file', label: 'estimates', idPattern: '^([A-Z]+-[0-9]+)' },
    { match: 'specs/', kind: 'folder' },
  ];
}

/**
 * Validate + compile raw source entries into matchers. Defensive by design — attribution must
 * never break a collection run, so malformed entries are dropped (setup.js's config step is
 * the surface that reports them), and an invalid `idPattern` merely degrades to per-file ids.
 * @param {object[]} sources
 * @returns {{ kind: string, label: string|null, specRegex: RegExp, phaseRegex: RegExp|null, idRegex: RegExp|null }[]}
 */
function compileSpecSources(sources) {
  const compiled = [];
  if (!Array.isArray(sources)) return compiled;

  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    if (typeof src.match !== 'string' || src.match.trim() === '') continue;
    const kind = src.kind === 'folder' || src.kind === 'file' ? src.kind : null;
    if (!kind) continue;

    let label = null;
    if (src.label !== undefined && src.label !== null && src.label !== '') {
      label = sanitizeName(src.label);
      if (!label) continue; // a label failing the allowlist would poison every key it prefixes
    }

    // Normalize to forward slashes, exactly one trailing slash, no leading slash, then anchor
    // at a path-segment boundary so `specs/` never matches inside `ccb-hu-tm-specs/`.
    const matchPath = src.match.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '') + '/';
    if (matchPath === '/') continue;
    const prefix = `(?:^|/)${escapeRegExp(matchPath)}`;

    let idRegex = null;
    if (kind === 'file' && typeof src.idPattern === 'string' && src.idPattern) {
      try {
        idRegex = new RegExp(src.idPattern);
      } catch (_err) {
        idRegex = null; // keep collecting with per-file ids rather than dropping the source's data
      }
    }

    compiled.push(
      kind === 'folder'
        ? {
            kind,
            label,
            idRegex: null,
            specRegex: new RegExp(`${prefix}([^/]+)/`),
            phaseRegex: new RegExp(`${prefix}([^/]+)/${PHASE_FILE_SEGMENT}`),
          }
        : {
            kind,
            label,
            idRegex,
            specRegex: new RegExp(`${prefix}(?:[^/]+/)*([^/]+)\\.md`),
            phaseRegex: null,
          }
    );
  }
  return compiled;
}

/**
 * Raw capture -> emitted spec key: apply the source's idPattern (file kind), sanitize, prefix
 * with the source label. Null when the id fails the allowlist gate.
 */
function specKeyFromCapture(source, rawCapture) {
  let id = rawCapture;
  if (source.idRegex) {
    const m = rawCapture.match(source.idRegex);
    if (m) id = m[1] !== undefined ? m[1] : m[0];
  }
  const sanitized = sanitizeName(id);
  if (!sanitized) return null;
  return source.label ? `${source.label}/${sanitized}` : sanitized;
}

/**
 * Scan a request's `response[]` for skill and spec attribution. Only `toolInvocationSerialized`
 * entries are scanned — the only response-element kind Phase 1 retains verbatim (everything
 * else has its prose `value` stripped, so nothing else could carry a skill/spec path anyway).
 * Each entry is scanned as JSON text for (a) `file://` URIs matching the skill/spec path
 * patterns, percent-decoded before matching, and (b) the literal "Reading skill `<name>`"
 * message pattern. `specSources` must already be compiled via `compileSpecSources()`.
 */
function scanResponseForSkillsAndSpec(request, { includeBuiltinSkills, specSources }) {
  const skills = new Set();
  const phases = new Set();
  let spec = null;

  const response = Array.isArray(request && request.response) ? request.response : [];

  for (const entry of response) {
    if (!entry || typeof entry !== 'object' || entry.kind !== 'toolInvocationSerialized') continue;

    let text;
    try {
      text = JSON.stringify(entry);
    } catch (_err) {
      continue; // circular/unserializable entry — skip defensively, never throw
    }
    if (typeof text !== 'string') continue;

    const uriTokens = text.match(FILE_URI_TOKEN_PATTERN) || [];
    for (const rawUri of uriTokens) {
      const decoded = safeDecode(rawUri);

      if (!SPEC_PATH_EXCLUDE_PATTERN.test(decoded)) {
        for (const source of specSources) {
          if (!spec) {
            const specMatch = decoded.match(source.specRegex);
            if (specMatch && specMatch[1]) {
              const key = specKeyFromCapture(source, specMatch[1]);
              if (key) spec = key;
            }
          }

          if (source.phaseRegex) {
            const phaseMatch = decoded.match(source.phaseRegex);
            if (phaseMatch && phaseMatch[1] && phaseMatch[2]) {
              const specPart = sanitizeName(phaseMatch[1]);
              const phasePart = sanitizeName(phaseMatch[2]);
              if (specPart && phasePart) {
                phases.add(source.label ? `${source.label}/${specPart}/${phasePart}` : `${specPart}/${phasePart}`);
              }
            }
          }
        }
      }

      if (!includeBuiltinSkills && BUILTIN_SKILL_PATH_PATTERN.test(decoded)) continue;
      for (const pattern of SKILL_URI_PATTERNS) {
        const skillMatch = decoded.match(pattern);
        if (skillMatch && skillMatch[1]) {
          const sanitized = sanitizeName(skillMatch[1]);
          if (sanitized) skills.add(sanitized);
        }
      }
    }

    // Fresh RegExp instance per entry: copies source+flags but resets lastIndex, so a global
    // pattern can't leak matching state across response elements.
    const msgRegex = new RegExp(SKILL_MESSAGE_PATTERN);
    let msgMatch;
    while ((msgMatch = msgRegex.exec(text)) !== null) {
      const sanitized = sanitizeName(msgMatch[1]);
      if (sanitized) skills.add(sanitized);
    }
  }

  return { skills: Array.from(skills).sort(), spec, phases: Array.from(phases).sort() };
}

/**
 * Attribute one (privacy-stripped) request to an agent, skill(s), spec, and phase file(s).
 * `specSources` (raw config entries) takes precedence when non-empty; otherwise the built-in
 * defaults derived from `specRepoMarker` apply.
 * @param {object} request
 * @param {{ includeBuiltinSkills?: boolean, specRepoMarker?: string, specSources?: object[] }} [options]
 * @returns {{ agent: string, skills: string[], spec: string|null, phases: string[] }}
 */
function attribute(request, options = {}) {
  const includeBuiltinSkills = options.includeBuiltinSkills === true;
  const rawSources =
    Array.isArray(options.specSources) && options.specSources.length > 0
      ? options.specSources
      : defaultSpecSources(options.specRepoMarker);
  const specSources = compileSpecSources(rawSources);

  const agent = resolveAgent(request);
  const { skills, spec, phases } = scanResponseForSkillsAndSpec(request, { includeBuiltinSkills, specSources });

  return { agent, skills, spec, phases };
}

module.exports = {
  attribute,
  resolveAgent,
  sanitizeName,
  defaultSpecSources,
  compileSpecSources,
  NAME_ALLOWLIST,
  BUILTIN_AGENT,
};

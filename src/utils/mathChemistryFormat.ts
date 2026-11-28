/**
 * Deterministic Math & Chemistry Typography Formatter for StudyQuiz AI.
 *
 * Converts raw ASCII powers (x^2, 10^-3, m/s^2, Ca^2+, SO4^2-), subscripts (x_1, H_2O),
 * plain chemical formulas (H2O, CO2, H2SO4, C6H12O6, Ca(OH)2, CuSO4.5H2O, 2H2 + O2 -> 2H2O),
 * and common LaTeX snippets ($x^2$, \frac{1}{2}, \sqrt{x}, \times, \rightarrow)
 * into clean, readable textbook Unicode (x², 10⁻³, m/s², Ca²⁺, SO₄²⁻, H₂O, CO₂, H₂SO₄, C₆H₁₂O₆, Ca(OH)₂, CuSO₄·5H₂O, 2H₂ + O₂ → 2H₂O)
 * without corrupting normal English, Hinglish, or Hindi (Devanagari) text.
 */

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '−': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  'a': 'ᵃ',
  'b': 'ᵇ',
  'c': 'ᶜ',
  'd': 'ᵈ',
  'e': 'ᵉ',
  'f': 'ᶠ',
  'g': 'ᵍ',
  'h': 'ʰ',
  'i': 'ⁱ',
  'j': 'ʲ',
  'k': 'ᵏ',
  'l': 'ˡ',
  'm': 'ᵐ',
  'n': 'ⁿ',
  'o': 'ᵒ',
  'p': 'ᵖ',
  'r': 'ʳ',
  's': 'ˢ',
  't': 'ᵗ',
  'u': 'ᵘ',
  'v': 'ᵛ',
  'w': 'ʷ',
  'x': 'ˣ',
  'y': 'ʸ',
  'z': 'ᶻ',
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '−': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  'a': 'ₐ',
  'e': 'ₑ',
  'h': 'ₕ',
  'i': 'ᵢ',
  'j': 'ⱼ',
  'k': 'ₖ',
  'l': 'ₗ',
  'm': 'ₘ',
  'n': 'ₙ',
  'o': 'ₒ',
  'p': 'ₚ',
  'r': 'ᵣ',
  's': 'ₛ',
  't': 'ₜ',
  'u': 'ᵤ',
  'v': 'ᵥ',
  'x': 'ₓ',
};

const ALL_ELEMENTS = new Set<string>([
  'H', 'He',
  'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne',
  'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar',
  'K', 'Ca', 'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn', 'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr',
  'Rb', 'Sr', 'Y', 'Zr', 'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn', 'Sb', 'Te', 'I', 'Xe',
  'Cs', 'Ba', 'La', 'Ce', 'Pr', 'Nd', 'Pm', 'Sm', 'Eu', 'Gd', 'Tb', 'Dy', 'Ho', 'Er', 'Tm', 'Yb', 'Lu',
  'Hf', 'Ta', 'W', 'Re', 'Os', 'Ir', 'Pt', 'Au', 'Hg', 'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn',
  'Fr', 'Ra', 'Ac', 'Th', 'Pa', 'U', 'Np', 'Pu', 'Am', 'Cm', 'Bk', 'Cf', 'Es', 'Fm', 'Md', 'No', 'Lr',
]);

// Single-element molecules/allotropes safe to subscript (prevents false positives on Q1, B2, C1, V2, G4, etc.)
const HOMONUCLEAR_MOLECULES = new Set<string>([
  'H2', 'N2', 'O2', 'O3', 'F2', 'Cl2', 'Br2', 'I2', 'P4', 'S8', 'C60',
]);

const SIMPLE_FRACTIONS: Record<string, string> = {
  '1/2': '½',
  '1/3': '⅓',
  '2/3': '⅔',
  '1/4': '¼',
  '3/4': '¾',
  '1/5': '⅕',
  '2/5': '⅖',
  '3/5': '⅗',
  '4/5': '⅘',
  '1/6': '⅙',
  '5/6': '⅚',
  '1/8': '⅛',
  '3/8': '⅜',
  '5/8': '⅝',
  '7/8': '⅞',
};

const LATEX_SYMBOLS: Array<[RegExp, string]> = [
  [/\\rightleftharpoons\b/g, '⇌'],
  [/\\leftrightarrow\b/g, '↔'],
  [/\\Leftrightarrow\b/g, '⇔'],
  [/\\Rightarrow\b/g, '⇒'],
  [/\\rightarrow\b|\\to\b/g, '→'],
  [/\\leftarrow\b/g, '←'],
  [/\\times\b/g, '×'],
  [/\\cdot\b/g, '·'],
  [/\\div\b/g, '÷'],
  [/\\pm\b/g, '±'],
  [/\\mp\b/g, '∓'],
  [/\\leq?\b/g, '≤'],
  [/\\geq?\b/g, '≥'],
  [/\\neq?\b/g, '≠'],
  [/\\approx\b/g, '≈'],
  [/\\equiv\b/g, '≡'],
  [/\\propto\b/g, '∝'],
  [/\\infty\b/g, '∞'],
  [/\\circ\b|\\degree\b/g, '°'],
  [/\\Delta\b/g, 'Δ'],
  [/\\delta\b/g, 'δ'],
  [/\\Omega\b/g, 'Ω'],
  [/\\omega\b/g, 'ω'],
  [/\\Sigma\b/g, 'Σ'],
  [/\\sigma\b/g, 'σ'],
  [/\\Theta\b/g, 'Θ'],
  [/\\theta\b/g, 'θ'],
  [/\\Phi\b/g, 'Φ'],
  [/\\phi\b|\\varphi\b/g, 'φ'],
  [/\\pi\b/g, 'π'],
  [/\\alpha\b/g, 'α'],
  [/\\beta\b/g, 'β'],
  [/\\gamma\b/g, 'γ'],
  [/\\lambda\b/g, 'λ'],
  [/\\mu\b/g, 'μ'],
  [/\\rho\b/g, 'ρ'],
  [/\\eta\b/g, 'η'],
  [/\\tau\b/g, 'τ'],
  [/\\nu\b/g, 'ν'],
  [/\\sin\b/g, 'sin'],
  [/\\cos\b/g, 'cos'],
  [/\\tan\b/g, 'tan'],
  [/\\cot\b/g, 'cot'],
  [/\\sec\b/g, 'sec'],
  [/\\csc\b/g, 'csc'],
  [/\\log\b/g, 'log'],
  [/\\ln\b/g, 'ln'],
  [/\\lim\b/g, 'lim'],
  [/\\left([([|{])/g, '$1'],
  [/\\right([)\]|}])/g, '$1'],
  [/\\,/g, ' '],
  [/\\;/g, ' '],
  [/\\quad\b/g, ' '],
];

function toSuperscript(raw: string): string | null {
  const cleaned = raw.replace(/\s+/g, '');
  if (!cleaned) return null;
  let out = '';
  for (const ch of cleaned) {
    const mapped = SUPERSCRIPT_MAP[ch];
    if (!mapped) return null;
    out += mapped;
  }
  return out;
}

function toSubscript(raw: string): string | null {
  const cleaned = raw.replace(/\s+/g, '');
  if (!cleaned) return null;
  let out = '';
  for (const ch of cleaned) {
    const mapped = SUBSCRIPT_MAP[ch];
    if (!mapped) return null;
    out += mapped;
  }
  return out;
}

function digitsToSubscript(digits: string): string {
  let out = '';
  for (const ch of digits) {
    out += SUBSCRIPT_MAP[ch] ?? ch;
  }
  return out;
}

function convertLatexInsideText(text: string): string {
  let out = text;

  // Unwrap \text{...}, \mathrm{...}, \mathbf{...}, \operatorname{...}, \ce{...}
  for (let pass = 0; pass < 3; pass += 1) {
    out = out.replace(
      /\\(?:text|mathrm|mathbf|mathit|operatorname|ce)\{([^{}]*)\}/g,
      '$1'
    );
  }

  // Convert \sqrt[n]{x} and \sqrt{x} BEFORE \frac so nested \frac{...\sqrt{...}}{...} resolves cleanly
  for (let pass = 0; pass < 3; pass += 1) {
    out = out.replace(/\\sqrt\[(\d+)\]\{([^{}]+)\}/g, (_m, rootIdx: string, inner: string) => {
      const sup = toSuperscript(rootIdx) ?? rootIdx;
      const trimmed = inner.trim();
      return /^[A-Za-z0-9]+$/.test(trimmed) ? `${sup}√${trimmed}` : `${sup}√(${trimmed})`;
    });
    out = out.replace(/\\sqrt\{([^{}]+)\}/g, (_m, inner: string) => {
      const trimmed = inner.trim();
      return /^[A-Za-z0-9]+$/.test(trimmed) ? `√${trimmed}` : `√(${trimmed})`;
    });

    // Convert \frac{num}{den}
    out = out.replace(/\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g, (_m, numRaw: string, denRaw: string) => {
      const num = numRaw.trim();
      const den = denRaw.trim();
      const simpleKey = `${num}/${den}`;
      if (SIMPLE_FRACTIONS[simpleKey]) {
        return SIMPLE_FRACTIONS[simpleKey];
      }
      const needsNumParens = /[+\-\s]/.test(num) && !(num.startsWith('(') && num.endsWith(')'));
      const needsDenParens =
        (/[+\-\s*/]/.test(den) || /^\d+[A-Za-z]/.test(den)) &&
        !(den.startsWith('(') && den.endsWith(')'));
      return `${needsNumParens ? `(${num})` : num}/${needsDenParens ? `(${den})` : den}`;
    });
  }

  // Degree syntax like 90^\circ or 90^{\circ}
  out = out.replace(/\^\{\s*\\circ\s*\}|\^\\circ\b/g, '°');

  // Replace standard LaTeX math/chem commands
  for (const [rx, replacement] of LATEX_SYMBOLS) {
    out = out.replace(rx, replacement);
  }

  // Unwrap display & inline LaTeX delimiters: $$...$$, \[...\], \(...\), and $...$ (avoiding plain currency like "$50 and $100")
  out = out.replace(/\$\$([\s\S]+?)\$\$/g, (_m, inner: string) => inner.trim());
  out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_m, inner: string) => inner.trim());
  out = out.replace(/\\\(([\s\S]+?)\\\)/g, (_m, inner: string) => inner.trim());
  out = out.replace(/\$([^$\n]+?)\$/g, (full, inner: string) => {
    const trimmed = inner.trim();
    // Skip currency-like strings such as "$50" or "$12.50"
    if (/^\d+(?:[.,]\d+)?$/.test(trimmed)) return full;
    return trimmed;
  });

  return out;
}

function convertSuperscriptsAndExplicitSubscripts(text: string): string {
  let out = text;

  // 0. Degree shorthand like 90^o, 37^oC, 98.6^oF
  out = out.replace(/(\d)\^o([CFK])?(?![A-Za-z0-9_])/g, (_m, digit: string, unit: string | undefined) => {
    return `${digit}°${unit ?? ''}`;
  });

  // 1. Braced superscripts: x^{2}, 10^{-3}, SO4^{2-}, Fe^{3+}, (a+b)^{n+1}
  out = out.replace(/\^\{([^{}]+)\}/g, (full, inner: string) => {
    const sup = toSuperscript(inner);
    return sup ?? full;
  });

  // 2. Parenthesized exponents after base: x^(2), 10^(-3), x^(n+1), (a+b)^(2)
  out = out.replace(
    /([A-Za-z0-9)\]}°πθ])(\^\(([^()]{1,12})\))/g,
    (full, base: string, _exp: string, inner: string) => {
      const sup = toSuperscript(inner);
      return sup ? `${base}${sup}` : full;
    }
  );

  // 3. Bare superscripts: x^2, x^10, 10^-3, m/s^2, cm^3, Ca^2+, Fe^3+, SO4^2-, Cl^-, e^-, H^+, a^n, x^-1
  out = out.replace(
    /([A-Za-z0-9)\]}πθ])\^([+-]?\d+[+-]?|[+-]|[a-z])(?![A-Za-z0-9_])/g,
    (full, base: string, exp: string) => {
      // Degree shorthand like 90^o or 37^oC
      if (exp === 'o' && /\d$/.test(base)) {
        return `${base}°`;
      }
      const sup = toSuperscript(exp);
      return sup ? `${base}${sup}` : full;
    }
  );

  // 4. Braced subscripts: H_{2}O, x_{1}, log_{10}, a_{n}, T_{max}
  out = out.replace(/_\{([^{}]+)\}/g, (full, inner: string) => {
    const sub = toSubscript(inner);
    return sub ?? full;
  });

  // 5. Bare numeric subscripts: x_1, v_0, T_2, H_2O, H_2SO_4, CO_2, log_10 (never touch snake_case words like user_name)
  out = out.replace(
    /([A-Za-z)\]])_(\d+)(?![a-z0-9_])/g,
    (_full, base: string, digits: string) => `${base}${digitsToSubscript(digits)}`
  );

  // 6. Single-letter variable + single-letter subscript like a_n, x_i, S_n (guarded by word boundaries)
  out = out.replace(
    /(?<![A-Za-z0-9_])([A-Za-z])_([aehijklmnoprstuvx])(?![A-Za-z0-9_])/g,
    (full, base: string, subChar: string) => {
      const sub = SUBSCRIPT_MAP[subChar];
      return sub ? `${base}${sub}` : full;
    }
  );

  return out;
}

/**
 * Validates whether a single chemical component (without leading stoichiometric coefficient
 * and without trailing Unicode ion charge) is a genuine IUPAC chemical formula containing
 * at least one subscriptable count >= 2, and formats those counts as Unicode subscripts.
 */
function formatSingleChemicalComponent(rawCore: string): string | null {
  if (!rawCore || !/\d/.test(rawCore)) return null;

  // Allow homonuclear molecules explicitly (H2, O2, O3, N2, Cl2, Br2, I2, F2, P4, S8, C60)
  if (HOMONUCLEAR_MOLECULES.has(rawCore)) {
    return rawCore.replace(/\d+/g, (d) => digitsToSubscript(d));
  }

  // Must start with an uppercase element letter or '('
  if (!/^[A-Z(]/.test(rawCore)) return null;

  // Tokenize strictly into valid element symbols, counts (>= 2), and balanced parentheses
  let i = 0;
  let elementCount = 0;
  let hasSubscriptDigit = false;
  let parenDepth = 0;
  let formatted = '';

  while (i < rawCore.length) {
    const ch = rawCore[i];

    if (ch === '(') {
      parenDepth += 1;
      formatted += '(';
      i += 1;
      continue;
    }

    if (ch === ')') {
      if (parenDepth === 0) return null;
      parenDepth -= 1;
      formatted += ')';
      i += 1;
      // Optional count immediately after ')'
      const numMatch = rawCore.slice(i).match(/^\d+/);
      if (numMatch) {
        const numStr = numMatch[0];
        if (Number(numStr) < 2) return null;
        formatted += digitsToSubscript(numStr);
        hasSubscriptDigit = true;
        i += numStr.length;
      }
      continue;
    }

    if (ch >= 'A' && ch <= 'Z') {
      // Try 2-letter element first (e.g., Na, Cl, Ca, Fe, Mg, Al, Cu, Zn, Ba, Mn, Cr, Ag, Pb, Si, Br, He)
      const twoLetter = rawCore.slice(i, i + 2);
      const oneLetter = ch;
      let sym = '';

      if (twoLetter.length === 2 && twoLetter[1] >= 'a' && twoLetter[1] <= 'z') {
        if (ALL_ELEMENTS.has(twoLetter)) {
          sym = twoLetter;
        } else {
          return null;
        }
      } else if (ALL_ELEMENTS.has(oneLetter)) {
        sym = oneLetter;
      } else {
        return null;
      }

      elementCount += 1;
      formatted += sym;
      i += sym.length;

      // Optional subscript count right after element symbol
      const numMatch = rawCore.slice(i).match(/^\d+/);
      if (numMatch) {
        const numStr = numMatch[0];
        // Chemical formulas never write subscript "1" (blocks H1N1, A1, B1, C1, CO1, etc.)
        if (Number(numStr) < 2) return null;
        formatted += digitsToSubscript(numStr);
        hasSubscriptDigit = true;
        i += numStr.length;
      }
      continue;
    }

    // Any unexpected character means this token is NOT a chemical formula
    return null;
  }

  if (parenDepth !== 0) return null;
  if (!hasSubscriptDigit) return null;
  // Require at least 2 element tokens (so single-element codes like B12, V8, F16, Q2, C4 are never touched)
  if (elementCount < 2) return null;

  return formatted;
}

/**
 * Formats chemical formulas (including leading stoichiometric coefficients like 2H2O,
 * hydrated salts like CuSO4.5H2O / Na2CO3·10H2O / CaSO4·1/2H2O, and trailing ion charges like SO4²⁻).
 */
function convertChemicalFormulas(text: string): string {
  // Match candidate tokens that could be chemical formulas (possibly with leading coefficient, dot-hydrate, or superscript charge)
  return text.replace(
    /(?<![A-Za-z0-9_])((?:\d+)?[A-Za-z0-9()]+(?:[·.](?:(?:\d+\/\d+|\d+|½))?[A-Za-z0-9()]+)*)([⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])?(?![A-Za-z0-9_])/g,
    (full, token: string, chargeSuffix: string | undefined) => {
      if (!/\d/.test(token)) return full;

      // Handle hydrated salts split by '·' or '.' (e.g. CuSO4.5H2O, Na2CO3·10H2O, CaSO4.1/2H2O)
      if (/[·.]/.test(token)) {
        const dotParts = token.split(/[·.]/);
        // Only treat as hydrate if at least one part parses as a valid chemical formula and every part does
        const formattedParts: string[] = [];
        let anyConverted = false;

        for (const part of dotParts) {
          const leadMatch = part.match(/^(\d+\/\d+|\d+|½)?(.+)$/);
          if (!leadMatch) return full;
          const coeffRaw = leadMatch[1] ?? '';
          const core = leadMatch[2];
          const formattedCore = formatSingleChemicalComponent(core);
          if (!formattedCore) {
            // Allow plain valid un-subscripted salts like CaSO4? No, CaSO4 has 4 so it formats!
            // Allow NaCl or CuO (no digits) in hydrates only if every char is valid elements
            if (/^(?:[A-Z][a-z]?)+$/.test(core)) {
              formattedParts.push(`${SIMPLE_FRACTIONS[coeffRaw] ?? coeffRaw}${core}`);
              continue;
            }
            return full;
          }
          anyConverted = true;
          const niceCoeff = SIMPLE_FRACTIONS[coeffRaw] ?? coeffRaw;
          formattedParts.push(`${niceCoeff}${formattedCore}`);
        }

        if (!anyConverted) return full;
        return `${formattedParts.join('·')}${chargeSuffix ?? ''}`;
      }

      // Single compound optionally preceded by a stoichiometric coefficient (e.g. 2H2O, 6CO2, 2H2, 3O2)
      const leadMatch = token.match(/^(\d+)?(.+)$/);
      if (!leadMatch) return full;
      const coeff = leadMatch[1] ?? '';
      const core = leadMatch[2];

      const formattedCore = formatSingleChemicalComponent(core);
      if (!formattedCore) return full;

      return `${coeff}${formattedCore}${chargeSuffix ?? ''}`;
    }
  );
}

function convertArrowsAndOperators(text: string): string {
  return text
    .replace(/\s<=>\s/g, ' ⇌ ')
    .replace(/\s<->\s/g, ' ⇌ ')
    .replace(/\s->\s/g, ' → ')
    .replace(/\s=>\s/g, ' ⇒ ')
    .replace(/\s<=\s/g, ' ≤ ')
    .replace(/\s>=\s/g, ' ≥ ')
    .replace(/\s!=\s/g, ' ≠ ');
}

/**
 * Formats math exponents, roots, symbols, and chemical formulas cleanly into textbook Unicode
 * while protecting URLs from unintended modifications.
 */
export function formatMathAndChemistry(input: string): string {
  if (!input || typeof input !== 'string') return input;

  // Protect URLs so query strings or paths aren't altered
  const protectedUrls: string[] = [];
  let text = input.replace(/https?:\/\/[^\s)]+/g, (url) => {
    const idx = protectedUrls.length;
    protectedUrls.push(url);
    return `__URL_TOKEN_${idx}__`;
  });

  text = convertLatexInsideText(text);
  text = convertSuperscriptsAndExplicitSubscripts(text);
  text = convertChemicalFormulas(text);
  text = convertArrowsAndOperators(text);

  // Restore protected URLs
  if (protectedUrls.length > 0) {
    text = text.replace(/__URL_TOKEN_(\d+)__/g, (_m, idxStr: string) => {
      return protectedUrls[Number(idxStr)] ?? '';
    });
  }

  return text;
}

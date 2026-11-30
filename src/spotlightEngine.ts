export interface Alias {
  key: string;
  url: string;
}

export interface SkySettings {
  clouds: boolean;
  birds: boolean;
  intensity: number; // 1 | 2 | 3
  timeSky: boolean;
  easterEggs: boolean;
  showClock: boolean;
  customHour: number | null; // null = use system clock
  autoHideHud: boolean;
  aliases: Alias[];
}

export const DEFAULT_SKY_SETTINGS: SkySettings = {
  clouds: true,
  birds: true,
  intensity: 2,
  timeSky: true,
  easterEggs: true,
  showClock: true,
  customHour: null,
  autoHideHud: true,
  aliases: [],
};

// ---- Pure MV3-CSP-safe Math Evaluator ----

const MATH_FUNCS: Record<string, (...args: number[]) => number> = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  log: Math.log10,
  ln: Math.log,
  exp: Math.exp,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
};

const MATH_CONSTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

type Token =
  | { type: "num"; value: number }
  | { type: "id"; value: string }
  | { type: "op"; value: string }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" };

function tokenizeMath(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/\d/.test(ch) || (ch === "." && /\d/.test(expr[i + 1] ?? ""))) {
      let numStr = "";
      let dotCount = 0;
      while (i < expr.length && (/\d/.test(expr[i]) || expr[i] === ".")) {
        if (expr[i] === ".") {
          dotCount++;
          if (dotCount > 1) return null;
        }
        numStr += expr[i++];
      }
      const value = Number(numStr);
      if (!Number.isFinite(value)) return null;
      tokens.push({ type: "num", value });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let id = "";
      while (i < expr.length && /[a-zA-Z]/.test(expr[i])) {
        id += expr[i++];
      }
      tokens.push({ type: "id", value: id.toLowerCase() });
      continue;
    }
    if ("+-*/%^".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i++;
      continue;
    }
    return null;
  }
  return tokens;
}

function formatNumber(n: number): string {
  if (Object.is(n, -0) || n === 0) return "0";
  const abs = Math.abs(n);
  if (abs < 1e-12) return "0";
  const rounded = Number(n.toPrecision(12));
  if (abs >= 1e-9 && abs < 1e15) {
    // Avoid scientific notation for ordinary decimals like 1e-7
    const fixed = rounded.toFixed(10).replace(/\.?0+$/, "");
    if (!fixed.includes("e") && fixed !== "-0") return fixed;
  }
  return String(rounded);
}

export function tryCalc(expr: string): string | null {
  const trimmed = expr.trim();
  if (!trimmed) return null;

  const tokens = tokenizeMath(trimmed);
  if (!tokens || tokens.length === 0) return null;

  // Require at least one binary/math operator, implicit multiplication, or function call
  const hasOperatorOrFunc = tokens.some(
    (t, idx) =>
      (t.type === "op" &&
        idx > 0 &&
        tokens[idx - 1].type !== "op" &&
        tokens[idx - 1].type !== "lparen" &&
        tokens[idx - 1].type !== "comma") ||
      (t.type === "id" &&
        t.value in MATH_FUNCS &&
        tokens[idx + 1]?.type === "lparen") ||
      ((t.type === "lparen" || t.type === "id") &&
        idx > 0 &&
        (tokens[idx - 1].type === "num" || tokens[idx - 1].type === "rparen"))
  );
  if (!hasOperatorOrFunc) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };

  const canStartImplicitMul = (t: Token | undefined) =>
    t?.type === "lparen" || t?.type === "id";

  const parseTerm = (): number | null => {
    let left = parsePower();
    if (left === null) return null;
    while (true) {
      const next = peek();
      if (next?.type === "op" && "*/%".includes(next.value)) {
        consume();
        const right = parsePower();
        if (right === null) return null;
        if (next.value === "*") left *= right;
        else if (next.value === "/") {
          if (right === 0) return null;
          left /= right;
        } else {
          if (right === 0) return null;
          left %= right;
        }
      } else if (canStartImplicitMul(next)) {
        const right = parsePower();
        if (right === null) return null;
        left *= right;
      } else {
        break;
      }
    }
    return left;
  };

  const parsePower = (): number | null => {
    const left = parseUnary();
    if (left === null) return null;
    const next = peek();
    if (next?.type === "op" && next.value === "^") {
      consume();
      const right = parsePower();
      if (right === null) return null;
      return Math.pow(left, right);
    }
    return left;
  };

  const parseUnary = (): number | null => {
    const next = peek();
    if (next?.type === "op" && (next.value === "+" || next.value === "-")) {
      consume();
      const val = parseUnary();
      if (val === null) return null;
      return next.value === "-" ? -val : val;
    }
    return parsePrimary();
  };

  const parsePrimary = (): number | null => {
    const t = peek();
    if (!t) return null;
    if (t.type === "num") {
      consume();
      return t.value;
    }
    if (t.type === "id") {
      consume();
      if (peek()?.type === "lparen") {
        const fn = MATH_FUNCS[t.value];
        if (!fn) return null;
        consume(); // '('
        const args: number[] = [];
        if (peek()?.type !== "rparen") {
          const first = parseExpr();
          if (first === null) return null;
          args.push(first);
          while (peek()?.type === "comma") {
            consume();
            const arg = parseExpr();
            if (arg === null) return null;
            args.push(arg);
          }
        }
        if (peek()?.type !== "rparen") return null;
        consume(); // ')'
        if (args.length === 0) return null;
        if ((t.value === "min" || t.value === "max" || t.value === "pow") && args.length < 2) {
          return null;
        }
        return fn(...args);
      }
      if (t.value in MATH_CONSTS) {
        return MATH_CONSTS[t.value];
      }
      return null;
    }
    if (t.type === "lparen") {
      consume();
      const val = parseExpr();
      if (val === null || peek()?.type !== "rparen") return null;
      consume();
      return val;
    }
    return null;
  };

  // Fix unary minus precedence before exponentiation: -2^2 should be -(2^2) = -4
  // Let's handle unary vs power cleanly by rewriting parsePower/parseUnary:
  // Wait: in current parseTerm -> parsePower -> parseUnary, `-2^2` parses unary `-2` first -> `(-2)^2 = 4`.
  // Let's fix that by parsing power above primary and unary above power!
  const parseUnaryProper = (): number | null => {
    const next = peek();
    if (next?.type === "op" && (next.value === "+" || next.value === "-")) {
      consume();
      const val = parseUnaryProper();
      if (val === null) return null;
      return next.value === "-" ? -val : val;
    }
    return parsePowerProper();
  };

  const parsePowerProper = (): number | null => {
    const left = parsePrimary();
    if (left === null) return null;
    const next = peek();
    if (next?.type === "op" && next.value === "^") {
      consume();
      const right = parseUnaryProper();
      if (right === null) return null;
      return Math.pow(left, right);
    }
    return left;
  };

  // Use proper precedence inside parseTermProper/parseExprProper
  const parseExprProper = (): number | null => {
    let left = parseTermProper();
    if (left === null) return null;
    while (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parseTermProper();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };

  const parseTermProper = (): number | null => {
    let left = parseUnaryProper();
    if (left === null) return null;
    while (true) {
      const next = peek();
      if (next?.type === "op" && "*/%".includes(next.value)) {
        consume();
        const right = parseUnaryProper();
        if (right === null) return null;
        if (next.value === "*") left *= right;
        else if (next.value === "/") {
          if (right === 0) return null;
          left /= right;
        } else {
          if (right === 0) return null;
          left %= right;
        }
      } else if (canStartImplicitMul(next)) {
        const right = parseUnaryProper();
        if (right === null) return null;
        left *= right;
      } else {
        break;
      }
    }
    return left;
  };

  // Note: parsePrimary calls parseExpr recursively, so avoid dual parsers by keeping one clean chain.
  void parseExpr;
  void parsePower;
  void parseUnary;

  const parsePrimaryUnified = (): number | null => {
    const t = peek();
    if (!t) return null;
    if (t.type === "num") {
      consume();
      return t.value;
    }
    if (t.type === "id") {
      consume();
      if (peek()?.type === "lparen") {
        const fn = MATH_FUNCS[t.value];
        if (!fn) return null;
        consume();
        const args: number[] = [];
        if (peek()?.type !== "rparen") {
          const first = parseExprUnified();
          if (first === null) return null;
          args.push(first);
          while (peek()?.type === "comma") {
            consume();
            const arg = parseExprUnified();
            if (arg === null) return null;
            args.push(arg);
          }
        }
        if (peek()?.type !== "rparen") return null;
        consume();
        if (args.length === 0) return null;
        if ((t.value === "min" || t.value === "max" || t.value === "pow") && args.length < 2) {
          return null;
        }
        return fn(...args);
      }
      if (t.value in MATH_CONSTS) {
        return MATH_CONSTS[t.value];
      }
      return null;
    }
    if (t.type === "lparen") {
      consume();
      const val = parseExprUnified();
      if (val === null || peek()?.type !== "rparen") return null;
      consume();
      return val;
    }
    return null;
  };

  const parsePowerUnified = (): number | null => {
    const left = parsePrimaryUnified();
    if (left === null) return null;
    const next = peek();
    if (next?.type === "op" && next.value === "^") {
      consume();
      const right = parseUnaryUnified();
      if (right === null) return null;
      return Math.pow(left, right);
    }
    return left;
  };

  const parseUnaryUnified = (): number | null => {
    const next = peek();
    if (next?.type === "op" && (next.value === "+" || next.value === "-")) {
      consume();
      const val = parseUnaryUnified();
      if (val === null) return null;
      return next.value === "-" ? -val : val;
    }
    return parsePowerUnified();
  };

  const parseTermUnified = (): number | null => {
    let left = parseUnaryUnified();
    if (left === null) return null;
    while (true) {
      const next = peek();
      if (next?.type === "op" && "*/%".includes(next.value)) {
        consume();
        const right = parseUnaryUnified();
        if (right === null) return null;
        if (next.value === "*") left *= right;
        else if (next.value === "/") {
          if (right === 0) return null;
          left /= right;
        } else {
          if (right === 0) return null;
          left %= right;
        }
      } else if (canStartImplicitMul(next)) {
        const right = parseUnaryUnified();
        if (right === null) return null;
        left *= right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseExprUnified = (): number | null => {
    let left = parseTermUnified();
    if (left === null) return null;
    while (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parseTermUnified();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };

  void parseExprProper;

  const result = parseExprUnified();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }
  return formatNumber(result);
}

// ---- URL Detection ----

const NON_TLD_FILE_EXTS = new Set([
  "js", "ts", "tsx", "jsx", "css", "scss", "less", "html", "htm",
  "json", "xml", "yaml", "yml", "toml", "txt", "log", "pdf",
  "png", "jpg", "jpeg", "gif", "svg", "webp", "ico",
  "mp3", "mp4", "wav", "zip", "tar", "gz", "exe", "bat", "vbs",
  "cjs", "mjs", "cpp", "hpp", "c", "h", "cs", "java", "rb", "go",
  "rs", "php", "sql", "bak", "tmp", "lock", "env",
]);

function isValidPort(portStr: string | undefined): boolean {
  if (!portStr) return true;
  const p = Number(portStr);
  return Number.isInteger(p) && p >= 1 && p <= 65535;
}

export function parseUrlInput(input: string): string | null {
  const clean = input.trim();
  if (!clean || /\s/.test(clean)) return null;

  if (/^https?:\/\//i.test(clean)) {
    try {
      const u = new URL(clean);
      if (u.hostname && (u.hostname === "localhost" || u.hostname.includes("."))) {
        return u.href;
      }
      return null;
    } catch {
      return null;
    }
  }

  // localhost[:port][/path]
  const localhostMatch = clean.match(/^localhost(?::(\d{1,5}))?(?:[/?#].*)?$/i);
  if (localhostMatch && isValidPort(localhostMatch[1])) {
    return `http://${clean}`;
  }

  // IPv4[:port][/path]
  const ipMatch = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?(?:[/?#].*)?$/);
  if (ipMatch) {
    const octets = [ipMatch[1], ipMatch[2], ipMatch[3], ipMatch[4]].map(Number);
    if (octets.every((o) => o >= 0 && o <= 255) && isValidPort(ipMatch[5])) {
      return `http://${clean}`;
    }
    return null;
  }

  // Domain[:port][/path]
  const authority = clean.split(/[/?#]/, 1)[0];
  const colonIdx = authority.indexOf(":");
  const host = colonIdx >= 0 ? authority.slice(0, colonIdx) : authority;
  const port = colonIdx >= 0 ? authority.slice(colonIdx + 1) : undefined;
  if (colonIdx >= 0 && (!/^\d{1,5}$/.test(port ?? "") || !isValidPort(port))) {
    return null;
  }

  const labels = host.split(".");
  if (labels.length < 2) return null;
  if (!labels.every((l) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(l))) {
    return null;
  }

  const tld = labels[labels.length - 1].toLowerCase();
  if (!/^[a-z]{2,24}$/.test(tld)) return null;

  // Avoid mistaking plain filenames like "package.json" or "app.tsx" for domains
  const hasPathOrPort = authority.length < clean.length || colonIdx >= 0;
  if (!hasPathOrPort && labels.length === 2 && NON_TLD_FILE_EXTS.has(tld)) {
    return null;
  }

  try {
    const u = new URL(`https://${clean}`);
    return u.hostname ? `https://${clean}` : null;
  } catch {
    return null;
  }
}

// ---- Time Parsing ----

export function parseSkyTimeArg(arg: string): number | null {
  const s = arg.trim().toLowerCase();
  if (!s) return null;

  // 12-hour format: 7pm, 7:30am, 12:15 pm
  const ampmMatch = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/);
  if (ampmMatch) {
    let h = Number(ampmMatch[1]);
    const m = ampmMatch[2] ? Number(ampmMatch[2]) : 0;
    if (h < 1 || h > 12 || m < 0 || m >= 60) return null;
    if (ampmMatch[3] === "am") {
      if (h === 12) h = 0;
    } else {
      if (h !== 12) h += 12;
    }
    return h + m / 60;
  }

  // 24-hour HH:MM
  const hmMatch = s.match(/^(\d{1,2}):(\d{2})$/);
  if (hmMatch) {
    const h = Number(hmMatch[1]);
    const m = Number(hmMatch[2]);
    if (h < 0 || h > 23 || m < 0 || m >= 60) return null;
    return h + m / 60;
  }

  // Decimal hour: 0..23.99
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const val = Number(s);
    if (Number.isFinite(val) && val >= 0 && val < 24) {
      return val;
    }
  }

  return null;
}

export function formatHourLabel(h: number): string {
  const clamped = Math.max(0, Math.min(23.99, h));
  const hrs = Math.floor(clamped);
  const mins = Math.floor((clamped - hrs) * 60);
  const period = hrs >= 12 ? "PM" : "AM";
  const displayH = hrs % 12 === 0 ? 12 : hrs % 12;
  const displayM = mins < 10 ? `0${mins}` : String(mins);
  return `${displayH}:${displayM} ${period}`;
}

// ---- Command Registry ----

export interface CommandDoc {
  key: string;
  aliases?: string[];
  usage: string;
  description: string;
  category: "Search & AI" | "Quick Launch" | "Sky Controls" | "Actions";
  takesArg?: boolean;
}

export const COMMAND_DOCS: CommandDoc[] = [
  // Search & AI
  { key: "g", aliases: ["google"], usage: "g <query>", description: "Search Google", category: "Search & AI", takesArg: true },
  { key: "yt", aliases: ["youtube"], usage: "yt <query>", description: "Search YouTube", category: "Search & AI", takesArg: true },
  { key: "gpt", aliases: ["chatgpt"], usage: "gpt <prompt>", description: "Ask ChatGPT", category: "Search & AI", takesArg: true },
  { key: "claude", usage: "claude <prompt>", description: "Ask Claude", category: "Search & AI", takesArg: true },
  { key: "rd", aliases: ["reddit"], usage: "rd <sub|query>", description: "Open subreddit or search Reddit", category: "Search & AI", takesArg: true },
  { key: "gh", aliases: ["github"], usage: "gh <query>", description: "Search GitHub", category: "Search & AI", takesArg: true },
  { key: "wiki", aliases: ["wikipedia"], usage: "wiki <query>", description: "Search Wikipedia", category: "Search & AI", takesArg: true },
  { key: "x", aliases: ["tw", "twitter"], usage: "x <query>", description: "Search X / Twitter", category: "Search & AI", takesArg: true },
  { key: "maps", usage: "maps <place>", description: "Search Google Maps", category: "Search & AI", takesArg: true },
  { key: "npm", usage: "npm <package>", description: "Search npm packages", category: "Search & AI", takesArg: true },

  // Quick Launch
  { key: "mail", aliases: ["gmail"], usage: "mail [query]", description: "Open or search Gmail", category: "Quick Launch", takesArg: true },
  { key: "drive", usage: "drive [query]", description: "Open or search Google Drive", category: "Quick Launch", takesArg: true },
  { key: "cal", aliases: ["calendar"], usage: "cal", description: "Open Google Calendar", category: "Quick Launch" },
  { key: "keep", usage: "keep", description: "Open Google Keep", category: "Quick Launch" },
  { key: "music", usage: "music [query]", description: "Open or search YouTube Music", category: "Quick Launch", takesArg: true },
  { key: "news", usage: "news", description: "Open Google News", category: "Quick Launch" },
  { key: "docs", usage: "docs", description: "Open Google Docs", category: "Quick Launch" },
  { key: "sheets", usage: "sheets", description: "Open Google Sheets", category: "Quick Launch" },

  // Sky Controls
  { key: "clouds", usage: "clouds [on|off]", description: "Toggle cloud animations", category: "Sky Controls", takesArg: true },
  { key: "birds", usage: "birds [on|off]", description: "Toggle bird animations", category: "Sky Controls", takesArg: true },
  { key: "intensity", usage: "intensity [1|2|3]", description: "Set wind and activity level", category: "Sky Controls", takesArg: true },
  { key: "clock", usage: "clock [on|off]", description: "Toggle center digital clock", category: "Sky Controls", takesArg: true },
  { key: "hud", usage: "hud [on|off]", description: "Toggle auto-hide top-right buttons", category: "Sky Controls", takesArg: true },
  { key: "eggs", usage: "eggs [on|off]", description: "Toggle easter eggs", category: "Sky Controls", takesArg: true },
  { key: "timesky", usage: "timesky [on|off]", description: "Toggle clock-synced sky", category: "Sky Controls", takesArg: true },
  { key: "time", usage: "time [hour|reset]", description: "Show live time or preview sky hour", category: "Sky Controls", takesArg: true },
  { key: "settings", aliases: ["appearance", "prefs"], usage: "settings", description: "Open appearance settings", category: "Sky Controls" },
  { key: "reset", usage: "reset", description: "Restore default sky settings", category: "Sky Controls" },

  // Actions
  { key: "date", usage: "date", description: "Show today's full date", category: "Actions" },
  { key: "fs", aliases: ["fullscreen"], usage: "fs", description: "Toggle fullscreen mode", category: "Actions" },
  { key: "meteor", aliases: ["meteors", "shower"], usage: "meteor", description: "Trigger meteor shower", category: "Actions" },
  { key: "timelapse", aliases: ["lapse"], usage: "timelapse", description: "Run 24-hour sky timelapse", category: "Actions" },
  { key: "wish", usage: "wish", description: "Spawn a shooting star", category: "Actions" },
  { key: "burst", usage: "burst", description: "Send a burst of birds", category: "Actions" },
  { key: "clear", usage: "clear", description: "Clear search bar", category: "Actions" },
  { key: "help", aliases: ["?", "commands"], usage: "help", description: "Show command reference", category: "Actions" },
];

// ---- Command Resolution ----

export type SpotlightOutcome =
  | { type: "open-url"; url: string }
  | { type: "open-settings" }
  | { type: "toggle-fullscreen" }
  | { type: "clear" }
  | { type: "toggle-help" }
  | { type: "calc"; value: string }
  | { type: "update-settings"; next: SkySettings; toastMessage: string }
  | { type: "dispatch-event"; eventName: string; toastMessage: string }
  | { type: "toast"; message: string };

export interface ParsedCommand {
  hasSlash: boolean;
  clean: string;
  cmd: string;
  rest: string;
  usedColon: boolean;
}

export function parseSpotlightInput(rawInput: string): ParsedCommand {
  const trimmed = rawInput.trim();
  const hasSlash = trimmed.startsWith("/");
  const clean = hasSlash ? trimmed.slice(1).trim() : trimmed;
  if (!clean) {
    return { hasSlash, clean: "", cmd: "", rest: "", usedColon: false };
  }

  // Support <cmd>:<query> except URL protocols, localhost:<port>, and IPv4:<port>
  const colonMatch = clean.match(/^([a-z0-9_-]+):(.*)$/i);
  if (colonMatch) {
    const prefix = colonMatch[1].toLowerCase();
    const afterColon = colonMatch[2];
    const isUrlPrefix =
      prefix === "http" ||
      prefix === "https" ||
      prefix === "localhost" ||
      /^\d+$/.test(prefix);
    if (!isUrlPrefix && !afterColon.startsWith("//")) {
      return {
        hasSlash,
        clean,
        cmd: prefix,
        rest: afterColon.trim(),
        usedColon: true,
      };
    }
  }

  const spaceMatch = clean.match(/^(\S+)(?:\s+([\s\S]*))?$/);
  return {
    hasSlash,
    clean,
    cmd: (spaceMatch?.[1] ?? "").toLowerCase(),
    rest: (spaceMatch?.[2] ?? "").trim(),
    usedColon: false,
  };
}

function parseBoolArg(arg: string): boolean | "toggle" | null {
  const s = arg.trim().toLowerCase();
  if (!s || s === "toggle") return "toggle";
  if (s === "on" || s === "true" || s === "1" || s === "yes" || s === "enable") return true;
  if (s === "off" || s === "false" || s === "0" || s === "no" || s === "disable") return false;
  return null;
}

function resolveAliasUrl(template: string, query: string): string {
  if (query) {
    if (template.includes("%s")) {
      return template.replace(/%s/g, encodeURIComponent(query));
    }
    const joiner = template.includes("?") ? "&" : "?";
    return `${template}${joiner}q=${encodeURIComponent(query)}`;
  }
  if (template.includes("%s")) {
    try {
      return new URL(template).origin;
    } catch {
      return template.replace(/%s/g, "");
    }
  }
  return template;
}

const SEARCH_BUILDERS: Record<string, (q: string) => string> = {
  g: (q) => (q ? `https://www.google.com/search?q=${encodeURIComponent(q)}` : "https://www.google.com"),
  google: (q) => SEARCH_BUILDERS.g(q),
  yt: (q) => (q ? `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` : "https://www.youtube.com"),
  youtube: (q) => SEARCH_BUILDERS.yt(q),
  gpt: (q) => (q ? `https://chatgpt.com/?q=${encodeURIComponent(q)}` : "https://chatgpt.com"),
  chatgpt: (q) => SEARCH_BUILDERS.gpt(q),
  claude: (q) => (q ? `https://claude.ai/new?q=${encodeURIComponent(q)}` : "https://claude.ai"),
  rd: (q) => {
    if (!q) return "https://www.reddit.com";
    if (/^(?:r\/)?[a-z0-9_]{2,32}$/i.test(q)) {
      const sub = q.replace(/^r\//i, "");
      return `https://www.reddit.com/r/${encodeURIComponent(sub)}`;
    }
    return `https://www.reddit.com/search/?q=${encodeURIComponent(q)}`;
  },
  reddit: (q) => SEARCH_BUILDERS.rd(q),
  gh: (q) => (q ? `https://github.com/search?q=${encodeURIComponent(q)}` : "https://github.com"),
  github: (q) => SEARCH_BUILDERS.gh(q),
  wiki: (q) => (q ? `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}` : "https://en.wikipedia.org"),
  wikipedia: (q) => SEARCH_BUILDERS.wiki(q),
  x: (q) => (q ? `https://x.com/search?q=${encodeURIComponent(q)}` : "https://x.com"),
  tw: (q) => SEARCH_BUILDERS.x(q),
  twitter: (q) => SEARCH_BUILDERS.x(q),
  maps: (q) => (q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : "https://www.google.com/maps"),
  npm: (q) => (q ? `https://www.npmjs.com/search?q=${encodeURIComponent(q)}` : "https://www.npmjs.com"),
  mail: (q) => (q ? `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(q)}` : "https://mail.google.com"),
  gmail: (q) => SEARCH_BUILDERS.mail(q),
  drive: (q) => (q ? `https://drive.google.com/drive/search?q=${encodeURIComponent(q)}` : "https://drive.google.com"),
  music: (q) => (q ? `https://music.youtube.com/search?q=${encodeURIComponent(q)}` : "https://music.youtube.com"),
};

const QUICK_LAUNCH: Record<string, string> = {
  cal: "https://calendar.google.com",
  calendar: "https://calendar.google.com",
  keep: "https://keep.google.com",
  news: "https://news.google.com",
  docs: "https://docs.google.com",
  sheets: "https://sheets.google.com",
};

const INTENSITY_MAP: Record<string, 1 | 2 | 3> = {
  "1": 1,
  calm: 1,
  "2": 2,
  balanced: 2,
  "3": 3,
  lively: 3,
};

const INTENSITY_NAMES: Record<number, string> = {
  1: "Calm",
  2: "Balanced",
  3: "Lively",
};

export function resolveSpotlightInput(
  rawInput: string,
  settings: SkySettings,
  now: Date = new Date()
): SpotlightOutcome | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  const { clean, cmd, rest, usedColon } = parseSpotlightInput(raw);
  if (!clean) return null;

  // 1. Bare single-command actions (only when no trailing words, so "clear cache" searches Google)
  if (!rest && !usedColon) {
    if (cmd === "clear") return { type: "clear" };
    if (cmd === "help" || cmd === "?" || cmd === "commands") return { type: "toggle-help" };
    if (cmd === "settings" || cmd === "appearance" || cmd === "prefs") return { type: "open-settings" };
    if (cmd === "fs" || cmd === "fullscreen") return { type: "toggle-fullscreen" };
    if (cmd === "reset") {
      return {
        type: "update-settings",
        next: { ...DEFAULT_SKY_SETTINGS, aliases: settings.aliases },
        toastMessage: "Settings restored to defaults",
      };
    }
    if (cmd === "date") {
      const dateStr = now.toLocaleDateString(undefined, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      });
      return { type: "toast", message: dateStr };
    }
    if (cmd === "meteor" || cmd === "meteors" || cmd === "shower") {
      return { type: "dispatch-event", eventName: "archive:meteors", toastMessage: "Meteor shower unlocked." };
    }
    if (cmd === "timelapse" || cmd === "lapse") {
      return { type: "dispatch-event", eventName: "archive:timelapse", toastMessage: "Time machine: one whole day in 20 seconds." };
    }
    if (cmd === "wish") {
      return { type: "dispatch-event", eventName: "archive:wish", toastMessage: "Make a wish." };
    }
    if (cmd === "burst") {
      return { type: "dispatch-event", eventName: "archive:burst", toastMessage: "Birds taking flight." };
    }
  }

  // 2. Sky toggle CLI commands (only when no arg or valid boolean/toggle arg)
  const boolToggleField: Partial<Record<string, { field: keyof Pick<SkySettings, "clouds" | "birds" | "showClock" | "autoHideHud" | "easterEggs" | "timeSky">; label: string }>> = {
    clouds: { field: "clouds", label: "Clouds" },
    birds: { field: "birds", label: "Birds" },
    clock: { field: "showClock", label: "Center clock" },
    hud: { field: "autoHideHud", label: "HUD auto-hide" },
    eggs: { field: "easterEggs", label: "Easter eggs" },
    timesky: { field: "timeSky", label: "Time-based sky" },
  };

  const toggleSpec = boolToggleField[cmd];
  if (toggleSpec && !usedColon) {
    const parsedBool = parseBoolArg(rest);
    if (parsedBool !== null) {
      const nextVal = parsedBool === "toggle" ? !settings[toggleSpec.field] : parsedBool;
      return {
        type: "update-settings",
        next: { ...settings, [toggleSpec.field]: nextVal },
        toastMessage: `${toggleSpec.label}: ${nextVal ? "On" : "Off"}`,
      };
    }
  }

  // 3. Intensity command
  if (cmd === "intensity" && !usedColon) {
    if (!rest) {
      const nextLevel = ((settings.intensity % 3) + 1) as 1 | 2 | 3;
      return {
        type: "update-settings",
        next: { ...settings, intensity: nextLevel },
        toastMessage: `Intensity: Level ${nextLevel} (${INTENSITY_NAMES[nextLevel]})`,
      };
    }
    const level = INTENSITY_MAP[rest.toLowerCase()];
    if (level) {
      return {
        type: "update-settings",
        next: { ...settings, intensity: level },
        toastMessage: `Intensity: Level ${level} (${INTENSITY_NAMES[level]})`,
      };
    }
  }

  // 4. Time command
  if (cmd === "time" && !usedColon) {
    if (!rest) {
      const timeStr = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
      const dateStr = now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
      return { type: "toast", message: `${timeStr} - ${dateStr}` };
    }
    const lowerRest = rest.toLowerCase();
    if (lowerRest === "reset" || lowerRest === "auto" || lowerRest === "now") {
      return {
        type: "update-settings",
        next: { ...settings, customHour: null },
        toastMessage: "Sky synced to system clock",
      };
    }
    const parsedHour = parseSkyTimeArg(rest);
    if (parsedHour !== null) {
      return {
        type: "update-settings",
        next: { ...settings, customHour: parsedHour },
        toastMessage: `Sky preview set to ${formatHourLabel(parsedHour)}`,
      };
    }
  }

  // 5. Math calculation (no leading slash needed; also allow after slash if typed)
  const calc = tryCalc(clean);
  if (calc !== null) {
    return { type: "calc", value: calc };
  }

  // 6. Custom user-defined aliases
  const customAlias = settings.aliases?.find((a) => a.key.toLowerCase() === cmd);
  if (customAlias) {
    return { type: "open-url", url: resolveAliasUrl(customAlias.url, rest) };
  }

  // 7. Built-in Search & AI commands
  const searchBuilder = SEARCH_BUILDERS[cmd];
  if (searchBuilder) {
    return { type: "open-url", url: searchBuilder(rest) };
  }

  // 8. Quick Launch commands (bare only so "keep calm" searches Google)
  if (!rest && !usedColon && cmd in QUICK_LAUNCH) {
    return { type: "open-url", url: QUICK_LAUNCH[cmd] };
  }

  // 9. Direct URL detection
  const url = parseUrlInput(clean);
  if (url) {
    return { type: "open-url", url };
  }

  // 10. Fallback: Google Search (strip optional leading / if user used slash)
  const searchTerm = raw.startsWith("/") ? clean : raw;
  return {
    type: "open-url",
    url: `https://www.google.com/search?q=${encodeURIComponent(searchTerm)}`,
  };
}

// ---- Suggestions & Tab Autocomplete ----

export interface SpotlightSuggestion {
  id: string;
  label: string;
  hint: string;
  autocomplete?: string;
  executeValue: string;
}

export function getSpotlightSuggestions(
  rawInput: string,
  settings: SkySettings
): SpotlightSuggestion[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  const { hasSlash, clean, cmd, rest, usedColon } = parseSpotlightInput(rawInput);

  // Typing "/" alone shows popular command starters
  if (hasSlash && !clean) {
    return COMMAND_DOCS.slice(0, 6).map((doc) => ({
      id: `cmd-${doc.key}`,
      label: doc.usage,
      hint: doc.description,
      autocomplete: doc.takesArg ? `/${doc.key} ` : `/${doc.key}`,
      executeValue: doc.takesArg ? `/${doc.key} ` : `/${doc.key}`,
    }));
  }

  // If math evaluates, don't clutter with command suggestions
  if (tryCalc(clean) !== null) return [];

  // Contextual hints when user typed a command + space (e.g. "intensity ", "clouds ", "time ")
  const hasTrailingSpace = /\s$/.test(rawInput) && !rest;
  if (!usedColon && (rest || hasTrailingSpace)) {
    if (cmd === "clouds" || cmd === "birds" || cmd === "clock" || cmd === "hud" || cmd === "eggs" || cmd === "timesky") {
      if (!rest || "on".startsWith(rest.toLowerCase()) || "off".startsWith(rest.toLowerCase())) {
        return ["on", "off"]
          .filter((v) => !rest || v.startsWith(rest.toLowerCase()))
          .map((v) => ({
            id: `arg-${cmd}-${v}`,
            label: `${cmd} ${v}`,
            hint: `Turn ${cmd} ${v}`,
            autocomplete: `${cmd} ${v}`,
            executeValue: `${cmd} ${v}`,
          }));
      }
    }
    if (cmd === "intensity") {
      return [
        { k: "1", name: "Calm" },
        { k: "2", name: "Balanced" },
        { k: "3", name: "Lively" },
      ]
        .filter((item) => !rest || item.k.startsWith(rest) || item.name.toLowerCase().startsWith(rest.toLowerCase()))
        .map((item) => ({
          id: `arg-intensity-${item.k}`,
          label: `intensity ${item.k}`,
          hint: item.name,
          autocomplete: `intensity ${item.k}`,
          executeValue: `intensity ${item.k}`,
        }));
    }
    if (cmd === "time" && (!rest || "reset".startsWith(rest.toLowerCase()))) {
      return [
        { arg: "reset", hint: "Sync sky to system clock" },
        { arg: "6:00", hint: "Dawn preview" },
        { arg: "12:00", hint: "Midday preview" },
        { arg: "18:30", hint: "Sunset preview" },
        { arg: "22:00", hint: "Night preview" },
      ]
        .filter((item) => !rest || item.arg.startsWith(rest.toLowerCase()))
        .map((item) => ({
          id: `arg-time-${item.arg}`,
          label: `time ${item.arg}`,
          hint: item.hint,
          autocomplete: `time ${item.arg}`,
          executeValue: `time ${item.arg}`,
        }));
    }

    // Active search command preview
    const doc = COMMAND_DOCS.find((d) => d.key === cmd || d.aliases?.includes(cmd));
    const alias = settings.aliases?.find((a) => a.key.toLowerCase() === cmd);
    if (alias && rest) {
      return [
        {
          id: `exec-alias-${alias.key}`,
          label: `${alias.key} ${rest}`,
          hint: `Open ${alias.url}`,
          executeValue: rawInput,
        },
      ];
    }
    if (doc && doc.key in SEARCH_BUILDERS) {
      return [
        {
          id: `exec-${doc.key}`,
          label: rest ? `${doc.description}: "${rest}"` : `${doc.description} (type query or Enter to open)`,
          hint: "Enter",
          executeValue: rawInput,
        },
      ];
    }
    return [];
  }

  // Single token prefix matching against custom aliases + built-in commands
  const prefix = cmd;
  if (!prefix) return [];

  const matches: SpotlightSuggestion[] = [];
  const prefixWithSlash = hasSlash ? "/" : "";

  for (const a of settings.aliases ?? []) {
    const key = a.key.toLowerCase();
    if (key.startsWith(prefix)) {
      matches.push({
        id: `alias-${key}`,
        label: key,
        hint: `Alias -> ${a.url.replace(/^https?:\/\//, "")}`,
        autocomplete: `${prefixWithSlash}${key}`,
        executeValue: `${prefixWithSlash}${key}`,
      });
    }
  }

  for (const doc of COMMAND_DOCS) {
    const allNames = [doc.key, ...(doc.aliases ?? [])];
    const exactMatch = allNames.includes(prefix);
    const matchedName = exactMatch
      ? prefix
      : allNames.find((n) => n.startsWith(prefix));
    if (!matchedName) continue;

    // Avoid duplicate if custom alias already used the exact same key
    if (matches.some((m) => m.label === matchedName)) continue;

    matches.push({
      id: `cmd-${doc.key}`,
      label: doc.usage,
      hint: doc.description,
      autocomplete: doc.takesArg
        ? `${prefixWithSlash}${matchedName} `
        : `${prefixWithSlash}${matchedName}`,
      executeValue: `${prefixWithSlash}${matchedName}`,
    });
  }

  // Put exact matches first
  matches.sort((a, b) => {
    const aExact = a.executeValue.replace(/^\//, "").trim() === prefix ? 0 : 1;
    const bExact = b.executeValue.replace(/^\//, "").trim() === prefix ? 0 : 1;
    return aExact - bExact;
  });

  // If URL matches, show URL suggestion if no exact command match
  const directUrl = parseUrlInput(clean);
  if (directUrl && matches.every((m) => m.executeValue.replace(/^\//, "").trim() !== prefix)) {
    matches.unshift({
      id: "url-direct",
      label: `Open ${directUrl}`,
      hint: "URL",
      executeValue: rawInput,
    });
  }

  return matches.slice(0, 6);
}

#!/usr/bin/env node
/**
 * Phase 44 staging/prod environment preflight.
 *
 * This is intentionally offline: it validates variable presence and obvious
 * shapes only. It never contacts providers and never prints secret values.
 */

const ENVIRONMENTS = new Set(["local", "staging", "production"]);

function parseArgs(argv) {
  const out = { environment: "staging", help: false };
  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") out.help = true;
    else if (arg.startsWith("--env=")) out.environment = arg.slice("--env=".length);
    else if (arg === "--staging") out.environment = "staging";
    else if (arg === "--production") out.environment = "production";
    else if (arg === "--local") out.environment = "local";
    else {
      console.error(`[ERROR] Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  if (!ENVIRONMENTS.has(out.environment)) {
    console.error(`[ERROR] --env must be one of: ${[...ENVIRONMENTS].join(", ")}`);
    process.exit(2);
  }
  return out;
}

function usage() {
  console.log(`ExamForge staging preflight\n\nUsage:\n  npm run staging:preflight\n  node scripts/staging-preflight.mjs --env=staging\n  node scripts/staging-preflight.mjs --env=production\n\nThe command validates configuration shape and prints names/status only. It does not contact Vercel, Supabase, R2, Razorpay, AI providers, or any external service.`);
}

const SECRET_NAMES = new Set([
  "SUPABASE_SERVICE_ROLE_KEY",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "EXAMFORGE_BILLING_MUTATION_TOKEN",
  "GEMINI_API_KEY",
  "GROQ_API_KEY",
  "OPENROUTER_API_KEY",
]);

function value(name) {
  return process.env[name]?.trim() ?? "";
}

function isPresent(name) {
  return value(name).length > 0;
}

function line(status, name, detail = "") {
  const suffix = detail ? ` — ${detail}` : "";
  console.log(`[${status}] ${name}${suffix}`);
}

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

function ok(name, detail) {
  line("OK", name, detail);
  return true;
}
function missing(name, detail) {
  line("MISSING", name, detail);
  return false;
}
function invalid(name, detail) {
  line("INVALID", name, detail);
  return false;
}
function warn(name, detail) {
  line("WARN", name, detail);
  return true;
}
function skip(name, detail) {
  line("SKIP", name, detail);
  return true;
}

function parseUrl(raw) {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function isLocalHost(hostname) {
  return ["localhost", "127.0.0.1", "0.0.0.0", "::1"].includes(hostname);
}

function required(name, detail = "required") {
  return isPresent(name) ? ok(name, SECRET_NAMES.has(name) ? "configured (secret hidden)" : "configured") : missing(name, detail);
}

const { environment, help } = parseArgs(process.argv.slice(2));
if (help) {
  usage();
  process.exit(0);
}

console.log(`ExamForge ${environment.toUpperCase()} preflight`);
console.log("Values are never printed; only variable names and status are shown.\n");

check("NEXT_PUBLIC_SITE_URL", () => {
  const raw = value("NEXT_PUBLIC_SITE_URL");
  if (!raw) return environment === "local" ? warn("NEXT_PUBLIC_SITE_URL", "missing; local SEO falls back to http://localhost:3000") : missing("NEXT_PUBLIC_SITE_URL", "explicit non-local canonical origin required");
  const url = parseUrl(raw);
  if (!url) return invalid("NEXT_PUBLIC_SITE_URL", "must be an absolute URL");
  if (environment !== "local") {
    if (url.protocol !== "https:") return invalid("NEXT_PUBLIC_SITE_URL", "staging/production must use https");
    if (isLocalHost(url.hostname)) return invalid("NEXT_PUBLIC_SITE_URL", "staging/production must not use localhost");
  }
  return ok("NEXT_PUBLIC_SITE_URL", "absolute origin configured");
});

check("Supabase public URL", () => {
  const raw = value("NEXT_PUBLIC_SUPABASE_URL");
  if (!raw) return missing("NEXT_PUBLIC_SUPABASE_URL", "required for auth/database");
  const url = parseUrl(raw);
  if (!url) return invalid("NEXT_PUBLIC_SUPABASE_URL", "must be an absolute URL");
  if (environment !== "local" && url.protocol !== "https:") return invalid("NEXT_PUBLIC_SUPABASE_URL", "staging/production Supabase URL must be https");
  if (environment !== "local" && isLocalHost(url.hostname)) return invalid("NEXT_PUBLIC_SUPABASE_URL", "staging/production must not point at localhost");
  return ok("NEXT_PUBLIC_SUPABASE_URL", "configured");
});
check("NEXT_PUBLIC_SUPABASE_ANON_KEY", () => required("NEXT_PUBLIC_SUPABASE_ANON_KEY", "required for Supabase client"));
check("SUPABASE_SERVICE_ROLE_KEY", () => environment === "local" ? warn("SUPABASE_SERVICE_ROLE_KEY", isPresent("SUPABASE_SERVICE_ROLE_KEY") ? "configured (secret hidden)" : "missing; needed only for trusted admin/seeding jobs") : required("SUPABASE_SERVICE_ROLE_KEY", "required for staging/prod admin/seeding validation; server-only"));

for (const name of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"]) {
  check(name, () => required(name, "required for staging resource/PYQ validation"));
}
check("R2_ENDPOINT", () => {
  const raw = value("R2_ENDPOINT");
  if (!raw) return skip("R2_ENDPOINT", "optional; Cloudflare endpoint derived from R2_ACCOUNT_ID");
  return parseUrl(raw) ? ok("R2_ENDPOINT", "optional override configured") : invalid("R2_ENDPOINT", "must be a URL when set");
});
check("R2_URL_TTL_SECONDS", () => {
  const raw = value("R2_URL_TTL_SECONDS");
  if (!raw) return skip("R2_URL_TTL_SECONDS", "optional; default 900");
  const n = Number(raw);
  return Number.isInteger(n) && n >= 60 && n <= 3600 ? ok("R2_URL_TTL_SECONDS", "60–3600") : invalid("R2_URL_TTL_SECONDS", "must be integer 60–3600");
});

check("AI_PROVIDER", () => {
  const provider = value("AI_PROVIDER") || "mock";
  if (!["gemini", "groq", "openrouter", "mock"].includes(provider)) return invalid("AI_PROVIDER", "must be gemini, groq, openrouter or mock");
  if (environment !== "local" && provider === "mock") return invalid("AI_PROVIDER", "real staging/production must not use mock");
  return ok("AI_PROVIDER", provider === "mock" ? "mock/offline" : "real provider selected");
});
check("Selected AI provider key", () => {
  const provider = value("AI_PROVIDER") || "mock";
  const keyByProvider = { gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY", openrouter: "OPENROUTER_API_KEY" };
  if (provider === "mock") return environment === "local" ? skip("AI provider API key", "mock provider selected") : invalid("AI provider API key", "real staging/production requires a real provider key");
  return required(keyByProvider[provider], `required because AI_PROVIDER=${provider}`);
});
for (const name of ["AI_REQUEST_TIMEOUT_MS", "AI_MAX_ANSWERS_PER_DAY", "AI_MAX_QUIZZES_PER_DAY"]) {
  check(name, () => {
    const raw = value(name);
    if (!raw) return skip(name, name === "AI_REQUEST_TIMEOUT_MS" ? "optional; default 30000" : "optional; code default applies");
    const n = Number(raw);
    if (!Number.isInteger(n)) return invalid(name, "must be an integer");
    if (name === "AI_REQUEST_TIMEOUT_MS") return n >= 1000 && n <= 120000 ? ok(name, "1000–120000") : invalid(name, "must be 1000–120000");
    return n > 0 ? ok(name, "positive integer") : invalid(name, "must be positive");
  });
}

check("RAZORPAY_KEY_ID", () => {
  const raw = value("RAZORPAY_KEY_ID");
  if (!raw) return missing("RAZORPAY_KEY_ID", "required for Razorpay Test Mode validation");
  if (!/^rzp_test_[A-Za-z0-9]+$/.test(raw)) return invalid("RAZORPAY_KEY_ID", "must be Razorpay Test Mode key rzp_test_...; live keys are rejected");
  return ok("RAZORPAY_KEY_ID", "Test Mode key shape");
});
for (const name of ["RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "EXAMFORGE_BILLING_MUTATION_TOKEN"]) {
  check(name, () => {
    if (!isPresent(name)) return missing(name, "required for Razorpay Test Mode validation");
    if (name === "EXAMFORGE_BILLING_MUTATION_TOKEN" && value(name).length < 32) return invalid(name, "must be at least 32 characters");
    return ok(name, "configured (secret hidden)");
  });
}
for (const name of ["RAZORPAY_PLUS_MONTHLY_PLAN_ID", "RAZORPAY_PLUS_SEMESTER_PLAN_ID", "RAZORPAY_PLUS_ANNUAL_PLAN_ID"]) {
  check(name, () => {
    const raw = value(name);
    if (!raw) return missing(name, "required for Razorpay Test Mode validation");
    return /^plan_[A-Za-z0-9]+$/.test(raw) ? ok(name, "plan_... shape") : invalid(name, "must be a Razorpay plan_... id");
  });
}
check("RAZORPAY_SUBSCRIPTION_TOTAL_COUNT", () => {
  const raw = value("RAZORPAY_SUBSCRIPTION_TOTAL_COUNT");
  if (!raw) return skip("RAZORPAY_SUBSCRIPTION_TOTAL_COUNT", "optional; default 10");
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 120 ? ok("RAZORPAY_SUBSCRIPTION_TOTAL_COUNT", "1–120") : invalid("RAZORPAY_SUBSCRIPTION_TOTAL_COUNT", "must be integer 1–120");
});

check("Advertising provider", () => {
  const provider = (value("EXAMFORGE_AD_PROVIDER") || "none").toLowerCase();
  if (!["none", "test", "adsense"].includes(provider)) return invalid("EXAMFORGE_AD_PROVIDER", "must be none, test or adsense");
  if (environment !== "local" && provider === "test") return invalid("EXAMFORGE_AD_PROVIDER", "test provider is local-only");
  return ok("EXAMFORGE_AD_PROVIDER", provider);
});

check("NEXT_PUBLIC secret-name scan", () => {
  const bad = Object.keys(process.env).filter((name) => name.startsWith("NEXT_PUBLIC_") && /SECRET|SERVICE|API_KEY|TOKEN|WEBHOOK|PASSWORD/i.test(name));
  return bad.length === 0 ? ok("NEXT_PUBLIC_* secret-name scan", "no secret-like public variable names") : invalid("NEXT_PUBLIC_* secret-name scan", `secret-like public names: ${bad.join(", ")}`);
});

let pass = 0;
let fail = 0;
for (const { fn } of checks) {
  if (fn()) pass += 1;
  else fail += 1;
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) {
  console.log("Preflight failed: provide missing/invalid staging configuration through secure environment variables, not chat or committed files.");
  process.exit(1);
}
console.log("Preflight passed: configuration shape is ready for offline staging deployment checks. Run real provider/connectivity validation separately.");

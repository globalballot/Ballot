import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");
const TARGET_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);

function walkFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (TARGET_EXTENSIONS.has(path.extname(entry.name))) {
      results.push(fullPath);
    }
  }
  return results;
}

function isClientComponent(content) {
  const withoutLeadingComments = content
    .replace(/^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/g, "");
  return (
    withoutLeadingComments.startsWith('"use client"') ||
    withoutLeadingComments.startsWith("'use client'")
  );
}

function stripComments(content) {
  return content
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

const violations = [];
const files = walkFiles(SRC_DIR);

for (const filePath of files) {
  const relPath = path.relative(ROOT, filePath).replaceAll("\\", "/");
  const content = fs.readFileSync(filePath, "utf8");
  const codeOnly = stripComments(content);

  // 1. SUPABASE_SERVICE_ROLE_KEY must never appear in src/
  if (content.includes("SUPABASE_SERVICE_ROLE_KEY")) {
    violations.push(
      `${relPath}: Forbidden reference to SUPABASE_SERVICE_ROLE_KEY inside src/.`
    );
  }

  // 2. Client components must never import server-only security or server Supabase modules
  if (isClientComponent(content)) {
    const forbiddenImportPattern =
      /from\s+["']([^"']*(?:lib\/security\/|lib\/supabase\/server)[^"']*)["']|import\s*\(\s*["']([^"']*(?:lib\/security\/|lib\/supabase\/server)[^"']*)["']\s*\)/g;
    if (forbiddenImportPattern.test(codeOnly)) {
      violations.push(
        `${relPath}: Client component imports server-only security or Supabase server module.`
      );
    }
  }

  // 3. No dangerouslySetInnerHTML in src/
  if (codeOnly.includes("dangerouslySetInnerHTML")) {
    violations.push(
      `${relPath}: Forbidden usage of dangerouslySetInnerHTML.`
    );
  }

  // 4. Vote routes must never log optionIds or p_option_ids
  if (relPath.includes("/api/") && relPath.includes("/vote/")) {
    const consoleCalls = codeOnly.match(/console\.\w+\s*\([\s\S]*?\);/g) ?? [];
    for (const call of consoleCalls) {
      if (/\b(optionIds|p_option_ids)\b/.test(call)) {
        violations.push(
          `${relPath}: Vote route console log references optionIds or p_option_ids.`
        );
      }
    }
  }
}

if (violations.length > 0) {
  console.error("Security hygiene audit failed:");
  for (const item of violations) {
    console.error(`  - ${item}`);
  }
  process.exit(1);
}

console.log(
  `Security hygiene check passed across ${files.length} source files.`
);

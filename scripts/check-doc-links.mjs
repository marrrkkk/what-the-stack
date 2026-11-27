import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const documents = [
  ".junie/plans/design-chrome-tech-profiler.md",
  "README.md",
  "docs/README.md",
  "docs/WORK_TRACKER.md",
  "docs/architecture/catalog-update-contract.md",
  "docs/architecture/signal-collection-and-fingerprints.md",
  "docs/architecture/system-design.md",
  "docs/privacy/permissions-and-data-handling.md",
  "docs/product/mvp-requirements.md",
  "docs/product/results-and-evidence-ux.md",
  "docs/prompts/MASTER_PROMPT.md",
  "docs/prompts/plans/01-foundation-and-extension-shell.md",
  "docs/prompts/plans/02-page-signal-collection.md",
  "docs/prompts/plans/03-local-matching-and-evidence.md",
  "docs/prompts/plans/04-results-experience.md",
  "docs/prompts/plans/05-data-only-catalog-updates.md",
  "docs/prompts/plans/06-validation-release-and-maintenance.md",
  "docs/quality/testing-and-benchmarks.md",
  "docs/release/packaging-and-maintenance.md",
  "docs/research/chrome-platform-constraints.md",
  "docs/research/competitive-landscape.md",
  "tests/fixtures/README.md"
];

const missing = [];
let checkedLinks = 0;

for (const file of documents) {
  const contents = readFileSync(file, "utf8");
  for (const match of contents.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    const target = match[1].split("#", 1)[0];
    if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    checkedLinks += 1;
    const resolved = resolve(dirname(file), decodeURIComponent(target));
    if (!existsSync(resolved)) missing.push(`${file} -> ${target}`);
  }
}

if (missing.length > 0) {
  console.error(`Missing ${missing.length} relative Markdown link target(s):`);
  for (const link of missing) console.error(`- ${link}`);
  process.exitCode = 1;
} else {
  console.log(`Checked ${checkedLinks} relative Markdown file links across ${documents.length} project documents.`);
}
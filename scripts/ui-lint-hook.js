#!/usr/bin/env node
/**
 * ui-lint-hook.js
 * Cross-platform deterministic UI hard-gate anti-pattern scanner.
 *
 * Mode 1 (CLI / Skill Script):
 *   node ./scripts/ui-lint-hook.js <file1> [file2 ...]
 *   Logs findings to stderr and exits 1 if findings are detected.
 *
 * Mode 2 (Antigravity PostToolUse Hook):
 *   Reads JSON on stdin (extracts toolCall.args.Path or toolCall.args.TargetFile),
 *   logs findings to stderr, and outputs '{}' on stdout.
 */

const fs = require('fs');
const path = require('path');

const UI_EXTENSIONS = new Set([
  '.tsx', '.jsx', '.vue', '.svelte', '.astro', '.html', '.css', '.scss'
]);

const CHECKS = [
  {
    pattern: /user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?([^0-9]|$)/,
    message: 'P0 A11Y: Viewport meta disables user zoom (WCAG 1.4.4 violation).'
  },
  {
    pattern: /transition\s*:\s*all\b|transition-all\b/,
    message: "P1 PERF/MOTION: Avoid 'transition: all' / 'transition-all'; enumerate transform/opacity explicitly."
  },
  {
    pattern: /onPaste=\{[^}]*preventDefault/,
    message: 'P0 UX/A11Y: Blocking paste breaks password managers and WCAG 2.2 SC 3.3.8.'
  },
  {
    pattern: /<(div|span)[^>]*onClick=/,
    message: 'P1 A11Y: Click handler on <div> or <span>; use native <button> or <a>.'
  }
];

function scanContent(content) {
  const findings = [];
  for (const check of CHECKS) {
    if (check.pattern.test(content)) {
      findings.push(check.message);
    }
  }
  if (/outline-none|outline:\s*none|outline:\s*0\b/.test(content) && !/focus-visible/.test(content)) {
    findings.push("P0 A11Y: Outline removed without a visible ':focus-visible' replacement (WCAG 2.4.7).");
  }
  return findings;
}

function scanFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (!UI_EXTENSIONS.has(ext) || !fs.existsSync(filePath)) {
    return [];
  }
  const content = fs.readFileSync(filePath, 'utf8');
  return scanContent(content).map(message => ({ file: filePath, message }));
}

function readHookTargetPath(stdinText) {
  if (!stdinText.trim()) return '';
  try {
    const data = JSON.parse(stdinText);
    const args = (data && data.toolCall && data.toolCall.args) || {};
    return args.Path || args.TargetFile || '';
  } catch {
    return '';
  }
}

function main() {
  const cliTargets = process.argv.slice(2);
  const hookMode = cliTargets.length === 0;
  let targets = cliTargets;

  if (hookMode) {
    const stdinText = fs.readFileSync(0, 'utf8');
    const targetPath = readHookTargetPath(stdinText);
    targets = targetPath ? [targetPath] : [];
  }

  let totalFindings = 0;
  for (const target of targets) {
    const findings = scanFile(target);
    totalFindings += findings.length;
    for (const f of findings) {
      console.error(`[ui-lint] ${f.file}: ${f.message}`);
    }
  }

  if (hookMode) {
    process.stdout.write('{}\n');
    return;
  }

  if (totalFindings > 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { scanContent, scanFile, readHookTargetPath, UI_EXTENSIONS };

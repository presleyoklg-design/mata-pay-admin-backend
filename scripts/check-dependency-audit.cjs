#!/usr/bin/env node
'use strict';

const fs = require('node:fs');

const reportPath = process.argv[2];
if (!reportPath) {
  console.error('Usage: node scripts/check-dependency-audit.cjs <npm-audit-report.json>');
  process.exit(2);
}

let report;
try {
  report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
} catch {
  console.error('Échec de lecture du rapport npm audit : rapport JSON absent ou invalide.');
  process.exit(2);
}

const counts = report?.metadata?.vulnerabilities;
if (!counts || typeof counts !== 'object') {
  console.error('Rapport npm audit incomplet : résumé des vulnérabilités absent.');
  process.exit(2);
}

const high = Number(counts.high ?? 0);
const critical = Number(counts.critical ?? 0);
const moderate = Number(counts.moderate ?? 0);
const low = Number(counts.low ?? 0);

console.log(`npm audit — critical: ${critical}, high: ${high}, moderate: ${moderate}, low: ${low}`);

for (const [name, item] of Object.entries(report.vulnerabilities ?? {})) {
  console.log(`${item.severity}: ${name} (direct: ${Boolean(item.isDirect)}; fixAvailable: ${JSON.stringify(item.fixAvailable ?? null)})`);
}

if (critical > 0 || high > 0) {
  console.error('CI bloquée : corriger toutes les vulnérabilités critiques et élevées avant intégration.');
  process.exit(1);
}

if (moderate > 0 || low > 0) {
  console.warn('Avertissement : des vulnérabilités modérées ou faibles restent à examiner.');
}

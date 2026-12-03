#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const htmlPath = path.join(__dirname, '..', 'prototype', 'index.html');
if (!fs.existsSync(htmlPath)) throw new Error('prototype/index.html est introuvable.');
const html = fs.readFileSync(htmlPath, 'utf8');
const scripts = [...html.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)];

if (scripts.length === 0) throw new Error('Aucun script intégré trouvé dans le prototype ADMIN.');

for (let index = 0; index < scripts.length; index += 1) {
  try {
    new vm.Script(scripts[index][1], { filename: 'prototype/index.html:inline-script-' + (index + 1) });
  } catch (error) {
    console.error('Échec de syntaxe dans le script intégré ' + (index + 1) + '.');
    throw error;
  }
}

if (!/async\s+function\s+apiRequest\s*\(/.test(html)) {
  throw new Error('La fonction apiRequest doit être asynchrone.');
}
if (!/api-incident-report-form/.test(html)) {
  throw new Error('Le formulaire de signalement API est introuvable.');
}

console.log('PASS — ' + scripts.length + ' script(s) JavaScript du prototype ADMIN analysé(s)');
console.log('PASS — apiRequest est déclarée async');
console.log('PASS — formulaire de signalement API présent');

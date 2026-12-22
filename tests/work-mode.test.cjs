'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const chat = fs.readFileSync(path.join(__dirname, '..', 'src', 'views', 'ChatView.jsx'), 'utf8');
const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');

test('Arbeitsmodus ist auswählbar und fachlich auf Büroarbeit ausgerichtet', () => {
  assert.match(chat, /id: 'work', label: 'Arbeit'/);
  assert.match(chat, /icon: BriefcaseBusiness/);
  assert.match(chat, /MODUS: ARBEIT UND BÜRO/);
  assert.match(chat, /professionelle E-Mails/);
  assert.match(chat, /Besprechungsprotokolle/);
  assert.match(chat, /Excel-Formeln/);
});

test('Arbeitsmodus erfindet keine Geschäftsangaben und markiert fehlende Informationen', () => {
  assert.match(chat, /Erfinde niemals Firmennamen, Kundendaten, Preise/);
  assert.match(chat, /\[Kundenname\]/);
  assert.match(chat, /\[Nettopreis\]/);
  assert.match(chat, /rechtliche, steuerliche oder buchhalterische Prüfung/);
});

test('Arbeitsmodus hat sofort nutzbare Vorlagen für häufige Büroaufgaben', () => {
  assert.match(chat, /Formuliere eine professionelle E-Mail:/);
  assert.match(chat, /Besprechungsprotokoll aus diesen Notizen/);
  assert.match(chat, /Angebotsentwurf für:/);
  assert.match(chat, /priorisierten Arbeitsplan/);
  assert.match(chat, /Excel-Formel für:/);
  assert.match(chat, /mode === 'work' \? 'Beschreibe deine Arbeitsaufgabe/);
});

test('Arbeitsmodus wird in der Dokumentation als sechster Chatmodus erklärt', () => {
  assert.match(readme, /sechs Modi \(Schnell, Arbeit,/);
  assert.match(readme, /Angebotsentwürfe, Protokolle, Arbeitspläne, Tabellen und Excel-Formeln/);
});

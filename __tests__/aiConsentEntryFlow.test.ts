import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import { getAiPhotoEntryAction } from '../lib/aiConsentFlow';

const root = process.cwd();
const visibleProps = new Set([
  'accessibilityLabel', 'cancelLabel', 'confirmLabel', 'description',
  'hint', 'label', 'loadingLabel', 'message', 'placeholder', 'title',
]);
const sourceRoots = ['app', 'components', 'constants', 'lib', 'hooks', 'contexts', 'shared'];
const excludedFiles = new Set(['privacy-policy.tsx', 'terms-of-service.tsx']);

function sourceFiles(directory: string): string[] {
  return readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap(entry => {
    const relative = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(relative);
    return /\.(?:ts|tsx|js|jsx)$/.test(entry.name) ? [relative] : [];
  });
}

function collectStrings(node: ts.Node, output: string[]) {
  if (ts.isStringLiteralLike(node)) output.push(node.text);
  else if (ts.isTemplateExpression(node)) {
    output.push(node.head.text);
    for (const span of node.templateSpans) output.push(span.literal.text);
  }
  node.forEachChild(child => collectStrings(child, output));
}

function visibleStrings(file: string): string[] {
  const text = readFileSync(path.join(root, file), 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const output: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) output.push(node.getText(source).replace(/\s+/g, ' ').trim());
    if (ts.isJsxAttribute(node) && visibleProps.has(node.name.getText(source)) && node.initializer) {
      collectStrings(node.initializer, output);
    }
    if (ts.isJsxExpression(node) && node.expression &&
        (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      collectStrings(node.expression, output);
    }
    if (ts.isCallExpression(node) && /\.(?:alert|confirm|notify)$/.test(node.expression.getText(source))) {
      for (const argument of node.arguments) collectStrings(argument, output);
    }
    node.forEachChild(visit);
  };
  visit(source);
  return output.filter(Boolean);
}

test('stored permission selects analysis, manual entry, consent, or neutral wait', () => {
  assert.equal(getAiPhotoEntryAction('allowed'), 'analyse');
  assert.equal(getAiPhotoEntryAction('declined'), 'manual');
  assert.equal(getAiPhotoEntryAction('not_asked'), 'show_consent');
  assert.equal(getAiPhotoEntryAction('checking'), 'wait');
  assert.equal(getAiPhotoEntryAction('unavailable'), 'manual');
});

test('photo routes do not render the removed paused screen', () => {
  for (const file of [
    'app/add-item.tsx',
    'app/bulk-review.tsx',
    'app/multi-item-review.tsx',
    'components/CheckMyLookSheet.tsx',
  ]) {
    const source = readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(source, /AI processing is paused|Use AI for this photo/);
  }
  const addItem = readFileSync(path.join(root, 'app/add-item.tsx'), 'utf8');
  assert.match(addItem, /getAiProcessingPreference\(\)\.then\(preference =>/);
  assert.match(addItem, /aiPreference === 'checking' \?/);
  const photoGate = addItem.slice(addItem.indexOf('if (!preferenceChecked) {'), addItem.indexOf('setClassifying(true);'));
  assert.match(photoGate, /getAiPhotoEntryAction\(aiPreference\)/);
  assert.ok(photoGate.indexOf('getAiPhotoEntryAction(aiPreference)') < photoGate.indexOf('setStep(1)'));

  const bulk = readFileSync(path.join(root, 'app/bulk-review.tsx'), 'utf8');
  assert.match(bulk, /if \(preference === 'not_asked'\) setShowAiConsent\(true\)/);
  assert.match(bulk, /else if \(preference === 'declined'\) routeFirstPhotoManually\(\)/);
  const multi = readFileSync(path.join(root, 'app/multi-item-review.tsx'), 'utf8');
  assert.match(multi, /action === 'analyse'\) setPhase\('loading'\)/);
  assert.match(multi, /action === 'manual'\) continueInManualEntry\(\)/);
});

test('first-use permission sheet keeps the approved Amodka AI wording', () => {
  const source = readFileSync(path.join(root, 'components/AiProcessingConsent.tsx'), 'utf8');
  assert.ok(source.includes('A NOTE ON YOUR PHOTOS'));
  assert.ok(source.includes('Amodka AI reads your garment photos'));
  assert.ok(source.includes('To identify and prepare your garment, your selected photo is processed by Amodka AI. Your photo is sent securely to Amodka to do this. By selecting Allow Amodka AI, you give Amodka permission to use your selected photo for this purpose. You can decline and carry on by entering details yourself. You can change your choice at any time in Profile.'));
  assert.ok(source.includes('Learn more · Privacy Policy'));
  assert.ok(source.includes('label="Allow Amodka AI"'));
  assert.ok(source.includes("context === 'upload' ? 'Decline' : 'Not now'"));
  assert.ok(source.includes('loadingLabel="Saving preference…"'));
});

test('Profile names the permission Amodka AI and takes effect through the existing switch', () => {
  const profile = readFileSync(path.join(root, 'app/(tabs)/profile.tsx'), 'utf8');
  assert.ok(profile.includes('<Text style={styles.rowTitle}>Amodka AI</Text>'));
  assert.ok(profile.includes('Lets Amodka AI read your garment photos.'));
  assert.ok(profile.includes('accessibilityLabel="Amodka AI"'));
});

test('visible app copy does not name AI or image providers', () => {
  const forbidden = /\b(?:Gemini|PhotoRoom|Photoroom)\b|third[- ]party|\bAI models\b|image[- ]processing services?/i;
  for (const directory of sourceRoots) {
    for (const file of sourceFiles(directory)) {
      if (excludedFiles.has(path.basename(file))) continue;
      for (const value of visibleStrings(file)) {
        assert.doesNotMatch(value, forbidden, `${file}: ${value}`);
        if (/\bGoogle\b/i.test(value)) {
          const permittedGoogleContext =
            file === 'app/sign-in.tsx' ||
            /\bGoogle Play\b/i.test(value) ||
            /\bGoogle Photos\b/i.test(value);
          assert.ok(permittedGoogleContext, `${file}: ${value}`);
        }
      }
    }
  }
});

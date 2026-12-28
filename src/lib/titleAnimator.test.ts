import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BASE_BRAND_TITLE,
  formatAnimatedDocumentTitle,
  getRouteTitleLabel,
} from './titleAnimator.ts';

test('getRouteTitleLabel returns clear branded labels per route and tab', () => {
  assert.equal(getRouteTitleLabel('home', 'flight'), 'Flights, Hotels & Visa');
  assert.equal(getRouteTitleLabel('home', 'hotel'), 'Hotels & Resorts');
  assert.equal(getRouteTitleLabel('home', 'tour'), 'Tours & Packages');
  assert.equal(getRouteTitleLabel('flights'), 'Live Flight Search');
  assert.equal(getRouteTitleLabel('admin'), 'Admin Command Center');
});

test('formatAnimatedDocumentTitle includes brand name and cycles accent glyphs', () => {
  const f0 = formatAnimatedDocumentTitle('flights', 0);
  const f1 = formatAnimatedDocumentTitle('flights', 1);
  assert.ok(f0.includes(BASE_BRAND_TITLE));
  assert.ok(f0.includes('Live Flight Search'));
  assert.notEqual(f0, f1, 'consecutive animation frames should update the leading accent glyph');
});

test('formatAnimatedDocumentTitle supports static mode for reduced motion / SEO', () => {
  const staticTitle = formatAnimatedDocumentTitle('home', 3, 'flight', false);
  assert.equal(staticTitle, `${BASE_BRAND_TITLE} | Flights, Hotels & Visa`);
});

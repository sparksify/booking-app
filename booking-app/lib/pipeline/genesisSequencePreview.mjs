/**
 * Client-safe preview of the approved Franchise Genesis sequence.
 * Fills merge fields for a live lead. Does not call Smartlead.
 */

import { APPROVED_SEQUENCE, SEQUENCE_URL } from './franchiseSequence.mjs';

function clean(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
}

export function fillTemplate(text, lead) {
  const first = clean(lead?.owner_first) || '{{first_name}}';
  const company = clean(lead?.brand) || '{{company_name}}';
  const city = clean(lead?.city) || '{{city}}';
  return String(text || '')
    .replaceAll('{{first_name}}', first)
    .replaceAll('{{company_name}}', company)
    .replaceAll('{{city}}', city);
}

export function mergeGaps(lead) {
  const gaps = [];
  if (!clean(lead?.owner_first)) gaps.push('first name');
  if (!clean(lead?.brand) || lead.brand === 'Untitled') gaps.push('brand');
  if (!clean(lead?.city)) gaps.push('city');
  return gaps;
}

export function sequencePreview(lead) {
  return APPROVED_SEQUENCE.map(step => ({
    step: step.step,
    day: step.day,
    delay_in_days: step.delay_in_days,
    thread_subject: step.step === 1 ? null : fillTemplate('re: {{company_name}} in more cities?', lead),
    variants: step.variants.map(variant => ({
      label: variant.label,
      subject: variant.subject ? fillTemplate(variant.subject, lead) : '',
      body: fillTemplate(variant.body, lead),
    })),
  }));
}

export { SEQUENCE_URL };

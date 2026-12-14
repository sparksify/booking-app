/**
 * RADAR opener carried onto a lead and into the first line of the email.
 * A sourcing-agent quote is reused. Otherwise one line is extracted from
 * review text and the website excerpt. Nothing is invented.
 */

export const OPENER_MODEL = 'claude-haiku-4-5-20251001';
export const OPENER_TYPES = new Set(['a', 'b', 'c']);
export const OPENER_KEYS = [
  'opener_type',
  'opener_quote',
  'opener_url',
  'opener_date',
  'opener_platform',
  'opener_verified',
  'opener_captured_by',
];

function cleanText(value, max) {
  if (value == null) return null;
  const text = String(value).trim();
  if (!text || text.toLowerCase() === 'null') return null;
  return text.slice(0, max);
}

export function openerFromInput(raw, { strict = false } = {}) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const typeText = source.opener_type == null ? '' : String(source.opener_type).trim().toLowerCase();
  if (typeText && !OPENER_TYPES.has(typeText)) {
    if (strict) throw Object.assign(new Error("opener_type must be 'a', 'b', or 'c'."), { status: 400 });
  }
  let opener_verified = null;
  const verifiedRaw = source.opener_verified;
  if (verifiedRaw != null && verifiedRaw !== '') {
    if (verifiedRaw === true || verifiedRaw === 'true') opener_verified = true;
    else if (verifiedRaw === false || verifiedRaw === 'false') opener_verified = false;
    else if (strict) throw Object.assign(new Error('opener_verified must be true or false.'), { status: 400 });
  }
  return {
    opener_type: OPENER_TYPES.has(typeText) ? typeText : null,
    opener_quote: cleanText(source.opener_quote, 4000),
    opener_url: cleanText(source.opener_url, 2000),
    opener_date: cleanText(source.opener_date, 80),
    opener_platform: cleanText(source.opener_platform, 80),
    opener_verified,
    opener_captured_by: cleanText(source.opener_captured_by, 80),
  };
}

/** Keys worth writing. Empty strings and nulls stay off the row unless verified is explicitly false. */
export function presentOpener(raw) {
  const fields = openerFromInput(raw);
  const out = {};
  for (const key of OPENER_KEYS) {
    if (fields[key] != null && fields[key] !== '') out[key] = fields[key];
  }
  if (fields.opener_verified === false && fields.opener_quote) out.opener_verified = false;
  return out;
}

export function existingOpener(raw) {
  const fields = openerFromInput(raw);
  if (!fields.opener_quote) return null;
  return fields;
}

export function quoteAppearsVerbatim(quote, text) {
  const needle = String(quote || '').trim();
  const haystack = String(text || '');
  if (!needle || !haystack.trim()) return false;
  if (haystack.includes(needle)) return true;
  const squash = value => value.replace(/\s+/g, ' ').trim();
  return squash(haystack).includes(squash(needle));
}

function reviewPieces(biz) {
  const parts = [];
  if (biz?.review_text) parts.push(String(biz.review_text));
  if (biz?.reviews_text) parts.push(String(biz.reviews_text));
  if (Array.isArray(biz?.reviews)) {
    for (const review of biz.reviews) {
      if (typeof review === 'string') parts.push(review);
      else if (review && typeof review === 'object') parts.push(review.snippet || review.text || review.description || '');
    }
  }
  return parts.map(part => String(part).trim()).filter(Boolean);
}

export function reviewCorpus(biz) {
  return reviewPieces(biz).join('\n');
}

export function openerCorpus(biz) {
  const parts = [];
  const reviews = reviewCorpus(biz);
  if (reviews) parts.push(reviews);
  if (biz?.website_excerpt) parts.push(String(biz.website_excerpt).trim());
  return parts.filter(Boolean).join('\n');
}

function unwrapQuote(quote, corpus) {
  const trimmed = String(quote || '').trim();
  const wrapped = (trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith('“') && trimmed.endsWith('”'));
  if (!wrapped) return trimmed;
  const inner = trimmed.slice(1, -1).trim();
  if (inner && quoteAppearsVerbatim(inner, corpus) && !quoteAppearsVerbatim(trimmed, corpus)) return inner;
  return trimmed;
}

/**
 * Keep a model opener only when the quote is copied from the fetched text.
 * opener_verified is true only in that case. Anything else is dropped.
 */
export function acceptExtractedOpener(parsed, biz) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const corpus = openerCorpus(biz);
  const type = String(parsed.opener_type || '').trim().toLowerCase();
  const quote = unwrapQuote(parsed.opener_quote, corpus);
  if (!OPENER_TYPES.has(type) || !quote || quote.length > 400) return null;
  if (!quoteAppearsVerbatim(quote, corpus)) return null;
  const reviews = reviewCorpus(biz);
  const site = String(biz?.website_excerpt || '');
  const inReviews = quoteAppearsVerbatim(quote, reviews);
  const inSite = quoteAppearsVerbatim(quote, site);
  let platform = cleanText(parsed.opener_platform, 80);
  if (platform && !corpus.toLowerCase().includes(platform.toLowerCase())) {
    const googleReview = inReviews && /^google( maps)?$/i.test(platform) && /google/i.test(String(biz?.review_platform || ''));
    platform = googleReview ? 'Google' : null;
  }
  let url = cleanText(parsed.opener_url, 2000);
  const knownUrl = url && (corpus.includes(url) || url === biz?.website || url === biz?.review_url);
  if (!knownUrl) url = null;
  if (!url && inSite && biz?.website) url = cleanText(biz.website, 2000);
  if (!url && inReviews && biz?.review_url) url = cleanText(biz.review_url, 2000);
  return {
    opener_type: type,
    opener_quote: quote,
    opener_url: url,
    opener_date: null,
    opener_platform: platform,
    opener_verified: true,
    opener_captured_by: null,
  };
}

function openerPrompt(biz, corpus) {
  const name = biz?.business_name || 'this business';
  const city = biz?.city ? ` in ${biz.city}` : '';
  return `Extract ONE opener line for an email to the owner of ${name}${city}. Do not write the email.

Use the first priority that is actually present in the source text:
(a) a customer asking the business to open in another city
(b) a glowing review, quoted word for word
(c) a concrete expansion or website fact

Rules:
- Never invent a quote, a city, a platform, a URL, or a fact.
- opener_quote must be copied verbatim from the source text. Do not paraphrase, tidy, or combine sentences.
- If nothing real fits, set every field to null.
- opener_type is "a", "b", or "c" only when opener_quote is copied from the source.
- opener_url is a URL written in the source for that evidence, or null.
- opener_platform is where that quote was published, and only when the source says so, or null.

Source text:
${String(corpus).slice(0, 6000)}

Return ONLY valid JSON, no markdown:
{"opener_type":"a or b or c or null","opener_quote":"verbatim text or null","opener_url":"or null","opener_platform":"or null"}`;
}

async function requestOpener(biz, corpus, { fetchImpl, apiKey, model }) {
  const response = await fetchImpl('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 400,
      messages: [{ role: 'user', content: openerPrompt(biz, corpus) }],
    }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error?.message || 'Opener model request failed');
  const text = payload.content?.[0]?.text?.trim();
  if (!text) throw new Error('Empty response from opener model');
  try {
    return JSON.parse(text.replace(/```json|```/g, '').trim());
  } catch {
    return null;
  }
}

/**
 * Reuse a quote already on the lead, or extract one line.
 * Returns used_model true only when the model was called.
 */
export async function resolveOpener(biz, { fetchImpl = fetch, apiKey = process.env.ANTHROPIC_API_KEY, model = OPENER_MODEL, dryRun = false } = {}) {
  const existing = existingOpener(biz);
  if (existing) return { ...existing, skipped_model: true, used_model: false };
  if (dryRun || !openerCorpus(biz) || !apiKey) {
    return { opener_quote: null, skipped_model: true, used_model: false };
  }
  const parsed = await requestOpener(biz, openerCorpus(biz), { fetchImpl, apiKey, model });
  const opener = acceptExtractedOpener(parsed, biz);
  if (!opener) return { opener_quote: null, skipped_model: false, used_model: true };
  return { ...opener, skipped_model: false, used_model: true };
}

/** Columns to save on the lead. A fresh extraction replaces the stored opener. */
export function leadOpenerPatch(draft, biz) {
  if (draft?.opener_quote) {
    const fields = existingOpener(draft) || openerFromInput(draft);
    const prior = openerFromInput(biz);
    return {
      opener_type: fields.opener_type,
      opener_quote: fields.opener_quote,
      opener_url: fields.opener_url,
      opener_date: fields.opener_date || prior.opener_date,
      opener_platform: fields.opener_platform,
      opener_verified: fields.opener_verified,
      opener_captured_by: fields.opener_captured_by || prior.opener_captured_by,
    };
  }
  return presentOpener(biz);
}

/** Ready-to-use first sentence. Type b matches the review line the email sends. */
export function openerLine(lead) {
  const quote = String(lead?.opener_quote || '').replace(/\s+/g, ' ').trim();
  if (!quote) return '';
  const type = String(lead?.opener_type || '').trim().toLowerCase();
  const platform = String(lead?.opener_platform || '').replace(/\s+/g, ' ').trim();
  if (type === 'a') return `A customer asked you to open in another city: "${quote}".`;
  if (type === 'b') {
    return platform
      ? `Saw a review on ${platform} where a customer said "${quote}".`
      : `Saw a review where a customer said "${quote}".`;
  }
  if (type === 'c') return `Noticed this: "${quote}".`;
  return /[.!?]$/.test(quote) ? quote : `${quote}.`;
}

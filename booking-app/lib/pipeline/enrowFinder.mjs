/**
 * Enrow single email finder.
 * POST /email/find/single starts an async search. GET the same path with the
 * returned id until qualification is valid, invalid, or the timeout lands.
 * https://docs.enrow.io/api-reference/email-finder/find-single
 * No request is made when ENROW_API_KEY is empty.
 */

const ENROW_FIND_SINGLE = 'https://api.enrow.io/email/find/single';

function readKey(apiKey) {
  const key = String(apiKey ?? process.env.ENROW_API_KEY ?? '').trim();
  return key || null;
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

function call(credits) {
  const amount = Number(credits);
  return [{ finder: 'enrow', stage: 'email', credits: Number.isFinite(amount) ? amount : 0 }];
}

function emailFrom(body) {
  const qualification = String(body?.qualification || '').toLowerCase();
  if (qualification !== 'valid') return null;
  return typeof body.email === 'string' && body.email.includes('@') ? body.email : null;
}

export async function findEnrowEmail(person, domain, options = {}) {
  const key = readKey(options.apiKey);
  if (!key) return null;
  const first = String(person?.first || '').trim();
  const last = String(person?.last || '').trim();
  const companyDomain = String(domain || '').trim();
  if (!first || !last || !companyDomain) return null;

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const sleep = options.sleep || (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const timeoutMs = options.timeoutMs ?? 20000;
  const intervalMs = options.intervalMs ?? 2000;
  const maxAttempts = options.maxAttempts ?? 10;
  const headers = { 'x-api-key': key, 'Content-Type': 'application/json' };

  try {
    const started = await fetchImpl(ENROW_FIND_SINGLE, {
      method: 'POST',
      headers,
      body: JSON.stringify({ fullname: `${first} ${last}`, company_domain: companyDomain }),
      signal: AbortSignal.timeout(15000),
    });
    const posted = await readJson(started);
    if (!started.ok || !posted?.id) return { email: null, calls: call(0) };

    const deadline = Date.now() + timeoutMs;
    let attempts = 0;
    while (attempts < maxAttempts) {
      if (attempts > 0 && Date.now() >= deadline) break;
      attempts += 1;
      const polled = await fetchImpl(`${ENROW_FIND_SINGLE}?id=${encodeURIComponent(posted.id)}`, {
        headers: { 'x-api-key': key },
        signal: AbortSignal.timeout(15000),
      });
      const body = await readJson(polled);
      const qualification = String(body?.qualification || '').toLowerCase();
      if (polled.status === 202 || qualification === 'ongoing') {
        if (attempts >= maxAttempts || Date.now() >= deadline) break;
        await sleep(intervalMs);
        continue;
      }
      if (!polled.ok) return { email: null, calls: call(0) };
      return { email: emailFrom(body), calls: call(body?.credits_used) };
    }
    return { email: null, calls: call(posted.credits_used) };
  } catch {
    return { email: null, calls: call(0) };
  }
}

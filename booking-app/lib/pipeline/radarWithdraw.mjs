/**
 * withdraw_radar_lead — pull one submitted RADAR lead out of the pipeline.
 * Idempotent. Never sends email and never starts enrichment.
 * Callers: the owning agent, and Donna for any lead.
 */

export const REASON_CODES = [
  'rescored_low_priority',
  'already_franchising',
  'not_a_fit',
  'bad_data',
  'owner_asked_no_contact',
  'duplicate',
  'steve_request',
  'other',
];

export const PAID_ENRICHMENT_CALLS = ['anymail', 'enrow', 'fullenrich', 'prospeo', 'millionverifier'];

const BLOCKED_STATUSES = new Set(['contacted', 'approved']);
const CLOSED_STATUSES = new Set(['withdrawn', 'disqualified']);
const LOADED_SMARTLEAD = new Set(['loaded', 'ready_for_review']);

export function formatChicagoStamp(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now).map(part => [part.type, part.value]));
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return `${parts.year}-${parts.month}-${parts.day} ${hour}:${parts.minute}:${parts.second}`;
}

export function registryStatusForWatch(toWatch) {
  return toWatch ? 'withdrawn' : 'disqualified';
}

function watchOnly(value) {
  if (value === undefined || value === null) return true;
  if (value === false || value === 'false' || value === 0 || value === '0') return false;
  return true;
}

function validate(input) {
  const errors = [];
  const registryId = input?.registry_id || '';
  const submissionId = input?.submission_id || '';
  if (!registryId && !submissionId) errors.push('Either registry_id or submission_id must be provided');

  if (typeof input?.reason !== 'string' || !input.reason) errors.push('reason is required');
  else if (input.reason.trim().length < 10 || input.reason.length > 500) errors.push('reason must be 10-500 characters');

  if (!input?.reason_code) errors.push('reason_code is required');
  else if (!REASON_CODES.includes(input.reason_code)) errors.push(`invalid reason_code: ${input.reason_code}`);

  if (typeof input?.withdrawn_by !== 'string' || !input.withdrawn_by) errors.push('withdrawn_by is required');
  else if (input.withdrawn_by !== input.withdrawn_by.toLowerCase()) errors.push('withdrawn_by must be lowercase');

  return errors;
}

function output(fields) {
  return {
    ok: false,
    result: 'blocked_needs_steve',
    registry_id: null,
    submission_id: null,
    intake_status: null,
    smartlead: null,
    registry_status: null,
    credits_already_spent: false,
    notes: null,
    ...fields,
  };
}

export function withdrawHttpStatus(result) {
  if (!result) return 500;
  if (result.result === 'withdrawn' || result.result === 'already_withdrawn' || result.result === 'partial') return 200;
  const notes = String(result.notes || '');
  if (notes.startsWith('Validation error')) return 400;
  if (notes === 'Registry ID not found' || notes === 'Submission not found in registry') return 404;
  return 409;
}

/**
 * Paid-vendor names that already ran, from a genesis_intake result.
 * Stage `save` means the legacy enrich step has finished.
 */
export function creditsAlreadySpent(intake) {
  if (!intake) return false;
  if (intake.enrich_stage_passed === true) return true;
  if (intake.stage === 'save') return true;
  const result = intake.result && typeof intake.result === 'object' ? intake.result : null;
  if (!result) return false;
  const source = String(result.email_source || '');
  if (['anymail_person', 'enrow', 'fullenrich', 'fullenrich_personal', 'prospeo'].includes(source)) return true;
  if (result.verification) return true;
  const calls = Array.isArray(result.calls) ? result.calls : [];
  return calls.some(call => ['anymail_person', 'enrow', 'fullenrich', 'fullenrich_personal', 'prospeo', 'millionverifier'].includes(call?.finder));
}

/**
 * Collapse prospect and genesis_leads Smartlead columns into the hold-campaign
 * state withdraw_radar_lead understands. `loading` wins so a caller retries
 * instead of racing the push. Only a loaded (or ambiguously held) lead is paused.
 */
export function holdStateFromRows({ prospect = null, lead = null, email = '' } = {}) {
  const statuses = [prospect?.smartlead_status, lead?.smartlead_status].map(value => String(value || '').toLowerCase());
  const loadedAt = lead?.smartlead_loaded_at || null;
  let smartleadStatus = null;
  if (statuses.includes('loading')) smartleadStatus = 'loading';
  else if (statuses.includes('loaded') || loadedAt) smartleadStatus = 'loaded';
  else if (statuses.includes('outreach_needs_review')) smartleadStatus = 'ready_for_review';
  if (!smartleadStatus) return null;
  const leadId = email ? `email:${email}` : '';
  return {
    registry_id: prospect?.registry_id || null,
    smartlead_lead_id: leadId,
    smartlead_status: smartleadStatus,
    prospect_id: prospect?.id || null,
    genesis_lead_id: lead?.id || null,
  };
}

export async function withdrawRadarLead(inputData, db, smartlead, now = new Date()) {
  const input = inputData || {};
  const errors = validate(input);
  if (errors.length) {
    return output({ notes: `Validation error: ${errors.join('; ')}` });
  }

  const toWatch = watchOnly(input.to_watch);
  let registry = null;
  let registryId = input.registry_id || null;
  if (!registryId) {
    registry = await db.getRegistryBySubmissionId(input.submission_id);
    if (!registry) {
      return output({
        submission_id: input.submission_id,
        notes: 'Submission not found in registry',
      });
    }
    registryId = registry.id;
  } else {
    registry = await db.getRegistry(registryId);
    if (!registry) {
      return output({ registry_id: registryId, notes: 'Registry ID not found' });
    }
  }

  if (CLOSED_STATUSES.has(registry.status)) {
    return output({
      ok: true,
      result: 'already_withdrawn',
      registry_id: registryId,
      submission_id: registry.submission_id || null,
      registry_status: registry.status,
      notes: 'Already withdrawn',
    });
  }

  if (BLOCKED_STATUSES.has(registry.status)) {
    return output({
      registry_id: registryId,
      submission_id: registry.submission_id || null,
      registry_status: registry.status,
      notes: `Registry status ${registry.status} requires manual intervention`,
    });
  }

  const owner = String(registry.owner_agent || '');
  if (input.withdrawn_by !== 'donna' && owner.toLowerCase() !== input.withdrawn_by) {
    return output({
      registry_id: registryId,
      submission_id: registry.submission_id || null,
      notes: `Owner agent ${owner} does not match withdrawn_by ${input.withdrawn_by}`,
    });
  }

  const submissionId = registry.submission_id || null;
  let intake = submissionId ? await db.getIntake(submissionId) : null;
  if (!intake) intake = await db.getIntakeByIdempotencyKey(registryId);

  let intakeStatus = null;
  let creditsSpent = false;
  if (intake) {
    const intakeKey = intake.submission_id || intake.id;
    await db.setIntakeWithdrawnFlag(intakeKey, true);
    await db.updateIntakeStatus(intakeKey, 'failed', `withdrawn: ${input.reason_code}`);
    intakeStatus = 'failed';
    creditsSpent = await db.checkCreditsAlreadySpent(intakeKey);
  }

  const hold = await db.getPipelineProspects(registryId);
  let smartleadResult = 'never_loaded';
  let partial = false;
  if (hold) {
    if (hold.smartlead_status === 'loading') {
      return output({
        ok: false,
        result: 'retry_later',
        registry_id: registryId,
        submission_id: submissionId,
        intake_status: intakeStatus,
        notes: 'Smartlead is still loading; retry later',
      });
    }
    if (LOADED_SMARTLEAD.has(hold.smartlead_status)) {
      try {
        const removed = await smartlead.removeLeadFromCampaign(hold.smartlead_lead_id);
        if (removed) {
          await db.updateSmartleadStatus(registryId, 'withdrawn');
          smartleadResult = 'removed';
        } else {
          partial = true;
          smartleadResult = 'unconfirmed';
        }
      } catch {
        partial = true;
        smartleadResult = 'unconfirmed';
      }
    }
  }

  const targetStatus = registryStatusForWatch(toWatch);
  const stamp = formatChicagoStamp(now);
  const notesAppend = `\nWithdrawn by ${input.withdrawn_by} ${stamp} CT: ${input.reason_code}: ${input.reason}`;
  await db.updateRegistryStatus(registryId, targetStatus, notesAppend);

  await db.insertOutreachLog({
    registry_id: registryId,
    channel: 'note',
    action: 'disqualified',
    agent_name: input.withdrawn_by,
    message_preview: input.reason,
    metadata: {
      withdrawn: true,
      reason_code: input.reason_code,
      submission_id: submissionId,
      smartlead: smartleadResult,
      credits_already_spent: creditsSpent,
    },
  });

  let notes = input.reason;
  if (input.reason_code === 'already_franchising') {
    notes = `${input.reason}\n[FOLLOW-UP] Call capture_radar_portfolio for ${registryId} to sync portfolio.`;
  }

  return output({
    ok: true,
    result: partial ? 'partial' : 'withdrawn',
    registry_id: registryId,
    submission_id: submissionId,
    intake_status: intakeStatus,
    smartlead: smartleadResult,
    registry_status: targetStatus,
    credits_already_spent: creditsSpent,
    notes,
  });
}

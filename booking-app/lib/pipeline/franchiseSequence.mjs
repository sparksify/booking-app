/**
 * Approved Franchise Genesis sequence (Track A).
 * Day 0 / Day 3 / Day 8. Plain text, one link, no white-paper copy.
 * Smartlead delays between steps are 0, then 3, then 5 days.
 * Emails 2 and 3 leave the subject blank so they stay in the same thread.
 */

export const SEQUENCE_URL = 'https://www.halloway.co/franchiseyourbusiness';
export const CAN_SPAM_ADDRESS = 'Halloway · 4341 PGA Pkwy, Frisco, TX 75033';

const FOOTER = `${CAN_SPAM_ADDRESS}
Not interested? Reply "not now" or use the unsubscribe link Smartlead adds to this email.`;

function finish(body) {
  return `${body.trim()}\n\n${FOOTER}`;
}

const EMAIL_1 = finish(`{{first_name}},

I came across {{company_name}} while looking at standout local businesses in {{city}}.

I work with owners of independent businesses in {{city}} who've built something people line up for, and I keep asking the same question: could it work in ten more places without you standing in every one of them?

For some businesses, the answer is franchising: other owners invest their own capital to open locations under your brand, and you earn fees and royalties as it grows.

We put together a one-page walkthrough with a 5-minute video on how it works and a royalty calculator. You plug in your own numbers and see what 10, 25 or 50 locations could look like:
${SEQUENCE_URL}

There's no pitch on the page, just the numbers. If they look interesting, there's a spot at the bottom to book a quick call with me.

Steve Sparks
Halloway | halloway.co`);

const EMAIL_2 = finish(`{{first_name}}, just floating this back up.

Most owners I talk to have never run the royalty math on their own business. The calculator takes about two minutes:
${SEQUENCE_URL}

If franchising isn't on your radar, no problem. Just reply "not now" and I won't follow up.

Steve Sparks
Halloway | halloway.co`);

const EMAIL_3 = finish(`{{first_name}}, last note from me.

If you ever wonder whether {{company_name}} could grow through franchising, the 5-minute video and the calculator will stay up here:
${SEQUENCE_URL}

Happy to do a no-pressure 15-minute call whenever the timing's right.

Steve Sparks
Halloway | halloway.co`);

export const APPROVED_SEQUENCE = [
  {
    step: 1,
    day: 0,
    delay_in_days: 0,
    subject: '',
    variants: [
      { label: 'A', subject: '{{company_name}} in more cities?', body: EMAIL_1 },
      { label: 'B', subject: 'a question about {{company_name}}', body: EMAIL_1 },
    ],
  },
  {
    step: 2,
    day: 3,
    delay_in_days: 3,
    subject: '',
    variants: [{ label: 'A', subject: '', body: EMAIL_2 }],
  },
  {
    step: 3,
    day: 8,
    delay_in_days: 5,
    subject: '',
    variants: [{ label: 'A', subject: '', body: EMAIL_3 }],
  },
];

function htmlBody(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>\n');
}

/** Payload for Smartlead's campaign sequence endpoint. Not sent unless sync_sequence is requested. */
export function smartleadSequencePayload() {
  return {
    sequences: APPROVED_SEQUENCE.map(step => ({
      seq_number: step.step,
      seq_delay_details: { delay_in_days: step.delay_in_days },
      variant_distribution_type: step.variants.length > 1 ? 'MANUAL_EQUAL' : 'MANUAL_PERCENTAGE',
      seq_variants: step.variants.map(variant => ({
        subject: variant.subject,
        email_body: htmlBody(variant.body),
        variant_label: variant.label,
      })),
    })),
  };
}

export function approvedSequencePreview() {
  return APPROVED_SEQUENCE.map(step => ({
    step: step.step,
    day: step.day,
    delay_in_days: step.delay_in_days,
    variants: step.variants.map(variant => ({
      label: variant.label,
      subject: variant.subject,
      body: variant.body,
    })),
  }));
}

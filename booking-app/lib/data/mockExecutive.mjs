// @ts-check
/**
 * Synthetic data for the CEO Operating System screens. Every brand, candidate,
 * dollar amount and date here is invented example data; nothing is read from or
 * written to a database. Dates are built from `now`, so the screens look current.
 */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** @param {Date} now @param {number} msAgo */
const ago = (now, msAgo) => new Date(now.getTime() - msAgo).toISOString();
/** @param {Date} now @param {number} msAhead */
const ahead = (now, msAhead) => new Date(now.getTime() + msAhead).toISOString();

/** @type {import('./types').DecisionAction} */
const APPROVE = { key: 'approve', label: 'Approve', tone: 'primary' };
/** @type {import('./types').DecisionAction} */
const DECLINE = { key: 'decline', label: 'Decline', tone: 'quiet' };
/** @type {import('./types').DecisionAction} */
const REPLY = { key: 'reply', label: 'Reply', tone: 'primary' };
/** @type {import('./types').DecisionAction} */
const REDIRECT = { key: 'redirect', label: 'Redirect', tone: 'quiet' };

/** @param {Date} now @returns {import('./types').NeedItem[]} */
function seedNeeds(now) {
  return [
    {
      id: 'need-1',
      business: 'RADAR',
      title: 'Approve outreach campaign',
      detail: '40 qualified businesses are drafted and ready. Nothing sends until you approve.',
      valueUsd: 8000,
      status: 'open',
      outcome: null,
      createdAt: ago(now, 3 * HOUR),
      dueAt: ahead(now, 5 * HOUR),
      href: '/dashboard/radar?tab=outreach',
      actions: [APPROVE, DECLINE, REDIRECT],
    },
    {
      id: 'need-2',
      business: 'KANSO',
      title: 'Follow up with Sample Candidate',
      detail: 'Went quiet 6 days ago after the second call on Example Burger Franchise. Draft is ready.',
      valueUsd: 50000,
      status: 'open',
      outcome: null,
      createdAt: ago(now, 50 * MINUTE),
      dueAt: null,
      href: '/dashboard/leads',
      actions: [REPLY, REDIRECT],
    },
    {
      id: 'need-3',
      business: 'Joe',
      title: 'Joe asks: keep the Revenue Lab test at $5 a day?',
      detail: 'Top 3 opportunities are in. Joe wants a yes before the next paid run.',
      valueUsd: 150,
      status: 'open',
      outcome: null,
      createdAt: ago(now, 7 * HOUR),
      dueAt: ahead(now, 2 * DAY),
      href: '/dashboard/workforce',
      actions: [APPROVE, DECLINE, REDIRECT],
    },
    {
      id: 'need-4',
      business: 'KANSO',
      title: '3 no-shows need a reschedule',
      detail: 'Yesterday’s no-shows are sitting in the reschedule bucket.',
      valueUsd: 15000,
      status: 'open',
      outcome: null,
      createdAt: ago(now, 20 * HOUR),
      dueAt: null,
      href: '/dashboard/recovery',
      actions: [APPROVE, REDIRECT],
    },
    {
      id: 'need-5',
      business: 'KANSO',
      title: 'Confirm this week’s ad budget',
      detail: 'Budget is unchanged from last week.',
      valueUsd: null,
      status: 'done',
      outcome: 'Approved',
      createdAt: ago(now, 2 * DAY),
      dueAt: null,
      href: '/dashboard/ad-stats',
      actions: [APPROVE, DECLINE],
    },
  ];
}

/** @param {Date} now @returns {import('./types').Executive} */
function seedExecutive(now) {
  return {
    kpis: [
      { key: 'revenue', label: 'Revenue this month', value: 4200, kind: 'money', note: 'Commissions received so far', progress: null },
      { key: 'potential', label: 'Potential commissions', value: 186000, kind: 'money', note: 'Active pipeline', progress: null },
      { key: 'appointments', label: 'Appointments today', value: 5, kind: 'count', note: '2 high priority', progress: null },
      { key: 'ai_cost', label: 'AI operating costs today', value: 38.4, kind: 'money', note: 'of $75 daily budget', progress: 38.4 / 75 },
    ],
    bigThree: [
      { id: 'big-1', title: 'Call Sample Candidate on Example Burger Franchise', why: 'Quiet for 6 days. Highest commission still in play.', valueUsd: 50000, href: '/dashboard/leads' },
      { id: 'big-2', title: 'Approve the 40-business RADAR campaign', why: 'Drafts are ready; every day waiting delays first replies.', valueUsd: 8000, href: '/dashboard/radar?tab=outreach' },
      { id: 'big-3', title: 'Chase the overdue Sample Taco payment', why: 'Wire was due 9 days ago.', valueUsd: 4500, href: '/dashboard/revenue' },
    ],
    health: [
      { key: 'kanso_leads', name: 'KANSO Leads', href: '/dashboard/leads', status: 'green', line: '6 new leads today, 3 booked' },
      { key: 'kanso_recovery', name: 'KANSO Revenue Recovery', href: '/dashboard/recovery', status: 'yellow', line: '3 no-shows need a reschedule' },
      { key: 'radar', name: 'RADAR', href: '/dashboard/radar', status: 'green', line: 'Sending on schedule, 9 replies this week' },
    ],
    briefing: {
      text: 'Highest-value activity today is Sample Candidate: a $50K commission that went quiet after the second call. The 40-business RADAR campaign is ready for your approval, and nine replies came in this week. Meanwhile enrichment, inbox warm-up and the weekly ad report are moving without you.',
      readyForReview: 4,
      movingWithoutYou: 9,
    },
    income: {
      monthLabel: new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'long', year: 'numeric' }).format(now),
      netThisMonth: 1850,
      goalMonthly: 20000,
      phases: [
        { id: 'p1', label: 'Phase 1', detail: '$100 a day', monthlyTarget: 3000 },
        { id: 'p2', label: 'Phase 2', detail: 'First income engine', monthlyTarget: 5000 },
        { id: 'p3', label: 'Phase 3', detail: 'Multiple engines', monthlyTarget: 10000 },
        { id: 'p4', label: 'Phase 4', detail: 'Diversified', monthlyTarget: 20000 },
      ],
      engines: [
        { id: 'eng-1', name: 'Passport organizer', stage: 'Development', netThisMonth: 0 },
        { id: 'eng-2', name: 'AI SaaS', stage: 'Experiment', netThisMonth: 0 },
        { id: 'eng-3', name: 'Franchise newsletter', stage: 'Planning', netThisMonth: 0 },
        { id: 'eng-4', name: 'Digital e-commerce', stage: 'Experiment', netThisMonth: 1850 },
      ],
    },
  };
}

/** @param {Date} now @returns {import('./types').HomeSnapshot} */
export function seedHome(now) {
  return { generatedAt: now.toISOString(), needs: seedNeeds(now), executive: seedExecutive(now) };
}

/** Mirrors the Project Board columns. @param {Date} now @returns {import('./types').ProjectsSnapshot} */
export function seedProjects(now) {
  return {
    generatedAt: now.toISOString(),
    projects: [
      { id: 'proj-1', name: 'KANSO CEO Operating System, Phase 1', owner: 'Joe', status: 'In progress', eta: 'Dec 14 10:30 PM', latestUpdate: 'Menu, Command Center and section screens on mock data are in the pull request.', blocker: '', costToDate: 12.4, link: '/dashboard/hub' },
      { id: 'proj-2', name: 'Digital Product Discovery Engine', owner: 'Joe (Scout)', status: 'In progress', eta: 'Top 10 Dec 16 5 PM', latestUpdate: 'Sales estimates delivered; the free plan hides revenue, so that stays unknown.', blocker: '', costToDate: 6.1, link: null },
      { id: 'proj-3', name: 'Revenue Lab: FBA reimbursement gap finder', owner: 'Joe', status: 'Not started', eta: 'Top 3 Dec 15 5 PM', latestUpdate: 'Chosen as number one of the top 3. Research only so far.', blocker: 'Needs Steve’s pick before any build', costToDate: 0, link: null },
      { id: 'proj-4', name: 'KANSO Gmail extraction engine', owner: 'Joe', status: 'Not started', eta: 'v0 Dec 17', latestUpdate: 'Scoped to three email types; extraction has not started.', blocker: '', costToDate: 0, link: null },
      { id: 'proj-5', name: 'Shadow RADAR department', owner: 'Joe', status: 'In progress', eta: 'Dec 16 5 PM', latestUpdate: 'Bot designs and a first shadow run are next.', blocker: 'The $10 prefund needs Steve’s approval', costToDate: 0, link: '/dashboard/radar' },
    ],
  };
}

/** @param {Date} now @returns {import('./types').RevenueSnapshot} */
export function seedRevenue(now) {
  return {
    generatedAt: now.toISOString(),
    monthLabel: new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'long', year: 'numeric' }).format(now),
    targetMonthly: 15000,
    receivedMtd: 4200,
    commissions: [
      { id: 'com-1', brand: 'Example Smoothie Franchise', amount: 2700, status: 'received', date: ago(now, 6 * DAY) },
      { id: 'com-2', brand: 'Demo Pizza Franchise', amount: 1500, status: 'received', date: ago(now, 2 * DAY) },
      { id: 'com-3', brand: 'Sample Taco Franchise', amount: 4500, status: 'outstanding', date: ago(now, 9 * DAY) },
      { id: 'com-4', brand: 'Placeholder Fitness Franchise', amount: 12000, status: 'outstanding', date: ahead(now, 11 * DAY) },
      { id: 'com-5', brand: 'Example Cleaning Franchise', amount: 6000, status: 'outstanding', date: ahead(now, 24 * DAY) },
    ],
    deals: [
      { id: 'deal-1', brand: 'Example Burger Franchise', candidate: 'Sample Candidate', commission: 50000, stage: 'Discovery day done', expectedClose: ahead(now, 18 * DAY) },
      { id: 'deal-2', brand: 'Demo Coffee Franchise', candidate: 'Alex Example', commission: 18000, stage: 'Validation calls', expectedClose: ahead(now, 26 * DAY) },
      { id: 'deal-3', brand: 'Placeholder Tutoring Franchise', candidate: 'Jordan Demo', commission: 9000, stage: 'Signing', expectedClose: ahead(now, 6 * DAY) },
    ],
    projections: [
      { days: 30, amount: 18500 },
      { days: 60, amount: 31000 },
      { days: 90, amount: 52000 },
    ],
  };
}

/** @param {Date} now @returns {import('./types').ExperimentsSnapshot} */
export function seedExperiments(now) {
  return {
    generatedAt: now.toISOString(),
    experiments: [
      { id: 'exp-1', name: 'Passport organizer', stage: 'Development', hypothesis: 'A travel organizer for passports and documents sells at $24 with a 25% margin.', successCriteria: '50 sales in 30 days at a return rate under 5%.', budget: 600, spent: 180, deadline: ahead(now, 21 * DAY), recommendation: 'continue' },
      { id: 'exp-2', name: 'AI SaaS', stage: 'Experiment', hypothesis: 'Franchise consultants will pay $49 a month for automatic lead follow-up.', successCriteria: '10 paying users within 45 days.', budget: 1500, spent: 420, deadline: ahead(now, 34 * DAY), recommendation: null },
      { id: 'exp-3', name: 'Franchise newsletter', stage: 'Planning', hypothesis: 'A weekly newsletter reaches 2,000 would-be franchisees and earns sponsor revenue.', successCriteria: '2,000 subscribers and one sponsor by day 60.', budget: 400, spent: 0, deadline: ahead(now, 60 * DAY), recommendation: null },
      { id: 'exp-4', name: 'Digital e-commerce', stage: 'Experiment', hypothesis: 'Printable planners sell steadily with no stock to hold.', successCriteria: '$1,500 net a month by day 30.', budget: 300, spent: 290, deadline: ahead(now, 4 * DAY), recommendation: 'scale' },
    ],
  };
}

/** @param {Date} now @returns {import('./types').WorkforceSnapshot} */
export function seedWorkforce(now) {
  return {
    generatedAt: now.toISOString(),
    employees: [
      { id: 'ai-1', name: 'Donna', role: 'Chief of staff', accomplished: 'Wrote the morning briefing and routed 14 decisions.', output: { label: 'Decisions routed', unit: 'decision', value: 14 }, weekCost: 41.2, assignment: 'Command Center briefing', lastMeaningfulActivityAt: ago(now, 25 * MINUTE), blocked: false, blockedReason: '' },
      { id: 'ai-2', name: 'Joe', role: 'Builder and operator', accomplished: 'Shipped the mobile redesign and two research reports.', output: { label: 'Deliverables shipped', unit: 'deliverable', value: 3 }, weekCost: 58.7, assignment: 'KANSO CEO Operating System', lastMeaningfulActivityAt: ago(now, 4 * MINUTE), blocked: false, blockedReason: '' },
      { id: 'ai-3', name: 'Scout', role: 'Product discovery', accomplished: 'Validated 7 candidate digital products.', output: { label: 'Products validated', unit: 'product validated', value: 7 }, weekCost: 22.9, assignment: 'Digital Product Discovery Engine', lastMeaningfulActivityAt: ago(now, 3 * HOUR), blocked: false, blockedReason: '' },
      { id: 'ai-4', name: 'Grok Bot', role: 'Prospect research', accomplished: 'Submitted 96 sendable leads to RADAR.', output: { label: 'Sendable leads', unit: 'sendable lead', value: 96 }, weekCost: 38.4, assignment: 'RADAR intake', lastMeaningfulActivityAt: ago(now, 2 * DAY), blocked: true, blockedReason: 'Waiting on a new data credit pack' },
    ],
  };
}

/** @param {Date} now @returns {import('./types').WatchdogSnapshot} */
export function seedWatchdog(now) {
  return {
    generatedAt: now.toISOString(),
    items: [
      { id: 'w-1', kind: 'quiet_candidate', title: 'Sample Candidate has gone quiet', detail: 'No reply for 6 days after the second call.', valueUsd: 50000, ageDays: 6, href: '/dashboard/leads' },
      { id: 'w-2', kind: 'quiet_candidate', title: 'Alex Example has not booked validation calls', detail: 'Last opened the email 8 days ago.', valueUsd: 18000, ageDays: 8, href: '/dashboard/leads' },
      { id: 'w-3', kind: 'unanswered_email', title: 'Franchisor asked for updated candidate notes', detail: 'Email from Demo Coffee Franchise, unanswered for 3 days.', valueUsd: null, ageDays: 3, href: '/dashboard/inbox' },
      { id: 'w-4', kind: 'overdue_payment', title: 'Sample Taco Franchise commission is overdue', detail: 'Wire was due 9 days ago.', valueUsd: 4500, ageDays: 9, href: '/dashboard/revenue' },
      { id: 'w-5', kind: 'stalled_project', title: 'Revenue Lab is waiting on your pick', detail: 'No build starts until you choose one of the top 3.', valueUsd: null, ageDays: 1, href: '/dashboard/projects' },
      { id: 'w-6', kind: 'missed_followup', title: 'Follow-up after the Placeholder Tutoring signing call', detail: 'Planned for Friday, not sent.', valueUsd: 9000, ageDays: 3, href: '/dashboard/bookings' },
      { id: 'w-7', kind: 'waiting_on_steve', title: 'Three decisions are waiting on you', detail: 'The oldest is 20 hours old.', valueUsd: null, ageDays: 1, href: '/dashboard/hub' },
    ],
  };
}

/** @param {Date} now @returns {import('./types').IdeasSnapshot} */
export function seedIdeas(now) {
  return {
    generatedAt: now.toISOString(),
    ideas: [
      { id: 'idea-1', title: 'Sell a done-for-you intake form to franchise consultants', source: 'idea', category: 'SaaS', status: 'Researching', note: 'Donna is sizing the market.', capturedAt: ago(now, 4 * HOUR) },
      { id: 'idea-2', title: 'Video: how one consultant books 12 calls a week', source: 'video', category: 'Sales process', status: 'Parked', note: 'Transcript saved for the weekly review.', capturedAt: ago(now, 1 * DAY) },
      { id: 'idea-3', title: 'Candidates reply faster to text than email', source: 'observation', category: 'Follow-up', status: 'Parked', note: 'Worth testing against the next batch.', capturedAt: ago(now, 2 * DAY) },
      { id: 'idea-4', title: 'Podcast transcript on Amazon FBA seasonality', source: 'transcript', category: 'E-commerce', status: 'Parked', note: 'Feeds the Revenue Lab.', capturedAt: ago(now, 3 * DAY) },
      { id: 'idea-5', title: 'Weekly franchise newsletter', source: 'idea', category: 'Content', status: 'Promoted', note: 'Now a Business Experiment.', capturedAt: ago(now, 6 * DAY) },
    ],
  };
}

/** @param {Date} now @returns {import('./types').RecoverySnapshot} */
export function seedRecovery(now) {
  return {
    generatedAt: now.toISOString(),
    recoveredMtd: 7500,
    atRisk: 48000,
    cqOutstanding: 11,
    noShowsToReschedule: 3,
    cases: [
      { id: 'rec-1', name: 'Sample Candidate', stage: 'Went quiet after call 2', valueUsd: 50000, nextStep: 'Send the follow-up draft' },
      { id: 'rec-2', name: 'Casey Placeholder', stage: 'No-show yesterday', valueUsd: 12000, nextStep: 'Offer two new times' },
      { id: 'rec-3', name: 'Morgan Demo', stage: 'CQ outstanding 12 days', valueUsd: 9000, nextStep: 'Request the missing form' },
      { id: 'rec-4', name: 'Riley Example', stage: 'No-show yesterday', valueUsd: 6000, nextStep: 'Offer two new times' },
    ],
  };
}

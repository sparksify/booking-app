// @ts-check
/**
 * Synthetic data for the Home, RADAR and business screens. Every company,
 * person and number here is invented; nothing is read from or written to a
 * database. Dates are built from `now`, so the screens always look current.
 */

/** @typedef {import('./types').KansoDataSource} KansoDataSource */
/** @typedef {import('./types').NeedItem} NeedItem */
/** @typedef {import('./types').BusinessPulse} BusinessPulse */
/** @typedef {import('./types').PipelineStageKey} PipelineStageKey */
/** @typedef {import('./types').Project} Project */
/** @typedef {import('./types').CostTeam} CostTeam */
/** @typedef {import('./types').CostsSnapshot} CostsSnapshot */

import { splitFromItems } from './costMath.mjs';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** @param {Date} now @param {number} msAgo */
const ago = (now, msAgo) => new Date(now.getTime() - msAgo).toISOString();
/** @param {Date} now @param {number} msAhead */
const ahead = (now, msAhead) => new Date(now.getTime() + msAhead).toISOString();

/** @param {Date} now @returns {NeedItem[]} */
function seedNeeds(now) {
  return [
    {
      id: 'need-1',
      business: 'radar',
      title: 'Approve tomorrow’s outreach batch',
      detail: '22 sample prospects are drafted and waiting. Nothing sends until you approve.',
      status: 'open',
      createdAt: ago(now, 3 * HOUR),
      dueAt: ahead(now, 5 * HOUR),
      href: '/dashboard/radar?tab=outreach',
    },
    {
      id: 'need-2',
      business: 'radar',
      title: 'Sample Burger Co. wants a call',
      detail: 'Reply from a sample founder asking for times this week.',
      status: 'open',
      createdAt: ago(now, 50 * MINUTE),
      dueAt: null,
      href: '/dashboard/radar?tab=replies',
    },
    {
      id: 'need-3',
      business: 'kanso',
      title: '3 sample leads need a reschedule',
      detail: 'No-shows from yesterday are sitting in the reschedule bucket.',
      status: 'open',
      createdAt: ago(now, 20 * HOUR),
      dueAt: null,
      href: '/dashboard/leads',
    },
    {
      id: 'need-4',
      business: 'radar',
      title: 'One sending inbox looks unhealthy',
      detail: 'Sample inbox 3 of 4 shows a rising bounce rate. Pause or keep it.',
      status: 'open',
      createdAt: ago(now, 7 * HOUR),
      dueAt: ahead(now, 2 * DAY),
      href: '/dashboard/radar?tab=outreach',
    },
    {
      id: 'need-5',
      business: 'kanso',
      title: 'Confirm this week’s ad budget',
      detail: 'Sample budget is unchanged from last week.',
      status: 'done',
      createdAt: ago(now, 2 * DAY),
      dueAt: null,
      href: '/dashboard/ad-stats',
    },
  ];
}

/** @param {Date} now @returns {BusinessPulse[]} */
function seedBusinesses(now) {
  return [
    {
      key: 'radar',
      name: 'RADAR',
      line: 'Franchise-prospect outreach',
      href: '/dashboard/radar',
      connected: true,
      reason: '',
      health: { status: 'green', reason: 'Sending on schedule', updatedAt: ago(now, 12 * MINUTE) },
      metrics: [
        { key: 'new_today', label: 'New today', value: 14 },
        { key: 'new_week', label: 'This week', value: 63 },
        { key: 'outreach', label: 'Outreach sent', value: 148 },
        { key: 'replies', label: 'Replies', value: 9 },
      ],
    },
    {
      key: 'kanso',
      name: 'KANSO',
      line: 'Franchise sales revenue recovery',
      href: '/dashboard/analytics',
      connected: true,
      reason: '',
      health: { status: 'yellow', reason: '3 meetings need a reschedule', updatedAt: ago(now, 40 * MINUTE) },
      metrics: [
        { key: 'new_today', label: 'New leads', value: 6 },
        { key: 'booked', label: 'Booked', value: 3 },
        { key: 'showed', label: 'Showed', value: 2 },
        { key: 'cq_out', label: 'CQ outstanding', value: 11 },
      ],
    },
    {
      key: 'deal_flow',
      name: 'Deal Flow',
      line: 'Franchise deal flow',
      href: '/dashboard/business/deal-flow',
      connected: false,
      reason: 'No data yet',
      health: { status: 'unset', reason: '', updatedAt: null },
      metrics: [],
    },
  ];
}

/** @type {Array<[PipelineStageKey, string, number]>} */
const STAGES = [
  ['discovered', 'Discovered', 412],
  ['qualified', 'Qualified', 268],
  ['owner_found', 'Owner found', 191],
  ['email_verified', 'Email verified', 143],
  ['contacted', 'Contacted', 118],
  ['replied', 'Replied', 21],
  ['booked', 'Booked', 6],
];

/** @type {Array<[string, string, PipelineStageKey, number]>} */
const PROSPECTS = [
  ['Sample Burger Co.', 'Austin, TX', 'replied', 91],
  ['Example Taco House', 'Denver, CO', 'contacted', 84],
  ['Demo Smoothie Bar', 'Tampa, FL', 'email_verified', 79],
  ['Placeholder Pizza Works', 'Columbus, OH', 'owner_found', 76],
  ['Fictional Fitness Studio', 'Phoenix, AZ', 'booked', 88],
  ['Mockingbird Coffee', 'Nashville, TN', 'qualified', 72],
  ['Acme Car Wash (sample)', 'Atlanta, GA', 'contacted', 69],
  ['Test Kitchen Bakery', 'Raleigh, NC', 'discovered', 61],
];

/** @type {Array<[string, string, string, 'interested' | 'question' | 'not_now' | 'out_of_office', string, number, boolean]>} */
const REPLIES = [
  ['Sam Sample', 'Sample Burger Co.', 'Sample Burger Co.', 'interested', 'Sounds interesting. Do you have time Thursday or Friday for a quick call?', 50 * MINUTE, false],
  ['Dana Example', 'Example Taco House', 'Example Taco House', 'question', 'Can you send more detail on how the franchise fees are structured?', 4 * HOUR, false],
  ['Alex Demo', 'Demo Smoothie Bar', 'Demo Smoothie Bar', 'not_now', 'Not a fit this year, but check back in the spring.', 9 * HOUR, true],
  ['Jordan Placeholder', 'Placeholder Pizza Works', 'Placeholder Pizza Works', 'out_of_office', 'Out of the office until Monday with limited email access.', 21 * HOUR, true],
];

/** @param {Date} now @returns {import('./types').RadarSnapshot} */
function seedRadar(now) {
  return {
    generatedAt: now.toISOString(),
    today: { discovered: 14, contacted: 22, replies: 3, booked: 1 },
    stages: STAGES.map(([key, label, count]) => ({ key, label, count })),
    prospects: PROSPECTS.map(([company, place, stage, score], index) => ({
      id: `prospect-${index + 1}`,
      company,
      place,
      stage,
      score,
      updatedAt: ago(now, (index + 1) * 2 * HOUR),
    })),
    campaigns: [
      { id: 'camp-1', name: 'Food and beverage, first touch', status: 'sending', sent: 96, opened: 58, replied: 7, queued: 22 },
      { id: 'camp-2', name: 'Fitness studios, first touch', status: 'sending', sent: 52, opened: 27, replied: 2, queued: 0 },
      { id: 'camp-3', name: 'Car care, follow-up draft', status: 'draft', sent: 0, opened: 0, replied: 0, queued: 0 },
    ],
    sending: { dailyCap: 150, sentToday: 148, inboxesHealthy: 3, inboxesTotal: 4 },
    replies: REPLIES.map(([from, company, , tone, preview, msAgo, handled], index) => ({
      id: `reply-${index + 1}`,
      from,
      company,
      tone,
      preview,
      receivedAt: ago(now, msAgo),
      handled,
    })),
  };
}

/** Mirrors the Project Board columns. @type {Project[]} */
const PROJECTS = [
  { id: 'proj-1', name: 'KANSO mobile redesign', owner: 'Joe', status: 'In progress', eta: 'Dec 14 ~9:15 PM', latestUpdate: 'Menu, Home and RADAR built. Projects and Costs being added.', blocker: '', link: '/dashboard/hub' },
  { id: 'proj-2', name: 'Digital Product Discovery Engine', owner: 'Scout', status: 'In progress', eta: 'Dec 16 5 PM', latestUpdate: 'Sample: first batch of candidate products under review.', blocker: '', link: null },
  { id: 'proj-3', name: 'Revenue Lab FBA finder', owner: 'Joe', status: 'Not started', eta: null, latestUpdate: 'Sample: queued behind the discovery engine.', blocker: '', link: null },
  { id: 'proj-4', name: 'KANSO Gmail extraction engine', owner: 'Joe', status: 'Not started', eta: 'v0 Dec 17', latestUpdate: 'Sample: scoping the first version.', blocker: '', link: null },
  { id: 'proj-5', name: 'Shadow RADAR department', owner: 'Joe', status: 'In progress', eta: null, latestUpdate: 'Sample: running alongside the live RADAR.', blocker: '', link: '/dashboard/radar' },
];

/** Each team's spend is derived from its line items, so the totals always add up. @type {Array<Omit<CostTeam, 'weekSpend' | 'mtdSpend'>>} */
const COST_TEAMS = [
  {
    key: 'radar',
    name: 'RADAR',
    line: 'Franchise-prospect outreach',
    lineItems: [
      { id: 'radar-1', label: 'AI model usage', category: 'ai', week: 38.4, mtd: 112.1 },
      { id: 'radar-2', label: 'Sending inboxes', category: 'tools', week: 44, mtd: 132 },
      { id: 'radar-3', label: 'Outreach platform', category: 'tools', week: 17, mtd: 51 },
      { id: 'radar-4', label: 'Email finder credits', category: 'data', week: 52.5, mtd: 150.8 },
      { id: 'radar-5', label: 'Verification credits', category: 'data', week: 32, mtd: 96 },
    ],
    outputs: [
      { key: 'sendable_leads', unit: 'sendable lead', label: 'Sendable leads', week: 96, mtd: 298 },
      { key: 'replies', unit: 'reply', label: 'Replies', week: 9, mtd: 31 },
      { key: 'booked_calls', unit: 'booked call', label: 'Booked calls', week: 2, mtd: 5 },
    ],
    primaryOutput: 'sendable_leads',
    previousWeekSpend: 171,
    previousWeekPrimaryOutput: 78,
  },
  {
    key: 'kanso',
    name: 'KANSO Revenue Recovery',
    line: 'Franchise sales revenue recovery and the app',
    lineItems: [
      { id: 'kanso-1', label: 'AI model usage', category: 'ai', week: 22.1, mtd: 70.3 },
      { id: 'kanso-2', label: 'Booking and CRM subscriptions', category: 'tools', week: 118, mtd: 236 },
      { id: 'kanso-3', label: 'Lead data credits', category: 'data', week: 6.5, mtd: 19 },
    ],
    outputs: [
      { key: 'replies', unit: 'reply', label: 'Replies', week: 14, mtd: 52 },
      { key: 'booked_calls', unit: 'booked call', label: 'Booked calls', week: 3, mtd: 9 },
    ],
    primaryOutput: 'booked_calls',
    previousWeekSpend: 140,
    previousWeekPrimaryOutput: 2,
  },
  {
    key: 'deal_flow',
    name: 'FDF (Deal Flow)',
    line: 'Franchise deal flow',
    lineItems: [
      { id: 'fdf-1', label: 'AI model usage', category: 'ai', week: 4.2, mtd: 9.8 },
      { id: 'fdf-2', label: 'Software subscriptions', category: 'tools', week: 12, mtd: 24 },
    ],
    outputs: [
      { key: 'replies', unit: 'reply', label: 'Replies', week: 0, mtd: 0 },
      { key: 'booked_calls', unit: 'booked call', label: 'Booked calls', week: 0, mtd: 0 },
    ],
    primaryOutput: 'booked_calls',
    previousWeekSpend: 14,
    previousWeekPrimaryOutput: 0,
  },
  {
    key: 'joe_team',
    name: 'Joe’s team',
    line: 'Revenue Lab, Discovery Engine, shadow RADAR',
    lineItems: [
      { id: 'joe-1', label: 'Revenue Lab · AI usage', category: 'ai', week: 18, mtd: 41 },
      { id: 'joe-2', label: 'Discovery Engine · AI usage', category: 'ai', week: 15.5, mtd: 36 },
      { id: 'joe-3', label: 'Shadow RADAR · AI usage', category: 'ai', week: 7.5, mtd: 19 },
      { id: 'joe-4', label: 'Browser and scraping tools', category: 'tools', week: 9, mtd: 27 },
      { id: 'joe-5', label: 'Marketplace data credits', category: 'data', week: 14.3, mtd: 31.2 },
    ],
    outputs: [{ key: 'products_validated', unit: 'product validated', label: 'Products validated', week: 3, mtd: 7 }],
    primaryOutput: 'products_validated',
    previousWeekSpend: 58,
    previousWeekPrimaryOutput: 2,
  },
  {
    key: 'personal_admin',
    name: 'Personal / Admin',
    line: 'Assistants and software not tied to one team',
    lineItems: [
      { id: 'admin-1', label: 'AI assistant usage', category: 'ai', week: 8, mtd: 21 },
      { id: 'admin-2', label: 'Software subscriptions', category: 'tools', week: 34, mtd: 68 },
    ],
    outputs: [],
    primaryOutput: null,
    previousWeekSpend: 41,
    previousWeekPrimaryOutput: 0,
  },
];

/** @param {Date} now @returns {CostsSnapshot} */
function seedCosts(now) {
  return {
    generatedAt: now.toISOString(),
    monthLabel: new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'long', year: 'numeric' }).format(now),
    teams: COST_TEAMS.map(team => ({
      ...team,
      weekSpend: splitFromItems(team.lineItems, 'week'),
      mtdSpend: splitFromItems(team.lineItems, 'mtd'),
    })),
  };
}

/** @type {KansoDataSource} */
export const mockSource = {
  name: 'mock',

  async getHome(now = new Date()) {
    return {
      generatedAt: now.toISOString(),
      businesses: seedBusinesses(now),
      needs: seedNeeds(now),
      projects: PROJECTS,
      costs: seedCosts(now),
    };
  },

  async getRadar(now = new Date()) {
    return seedRadar(now);
  },

  async getCosts(now = new Date()) {
    return seedCosts(now);
  },

  async getCostTeam(key, now = new Date()) {
    return seedCosts(now).teams.find(team => team.key === key) || null;
  },

  async getBusiness(key, now = new Date()) {
    return seedBusinesses(now).find(business => business.key === key) || null;
  },
};

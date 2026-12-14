/**
 * Shapes the Home, RADAR and business screens render.
 *
 * Screens depend only on these types and on KansoDataSource. To read live
 * Supabase data, add a source in lib/data/index.mjs that returns the same
 * shapes; no screen changes.
 */

export type HealthStatus = 'green' | 'yellow' | 'red' | 'unset';

export interface PulseMetric {
  key: string;
  label: string;
  value: number;
}

export interface BusinessPulse {
  key: string;
  name: string;
  line: string;
  href: string;
  connected: boolean;
  /** Shown when connected is false. */
  reason: string;
  health: { status: HealthStatus; reason: string; updatedAt: string | null };
  metrics: PulseMetric[];
}

export type NeedStatus = 'open' | 'done';

export interface NeedItem {
  id: string;
  business: string;
  title: string;
  detail: string;
  status: NeedStatus;
  createdAt: string;
  dueAt: string | null;
  href: string | null;
}

export type ProjectStatus = 'Not started' | 'In progress' | 'Blocked' | 'In review' | 'Done';

/** One row of the Project Board. ETA and blocker are free text, as on the board. */
export interface Project {
  id: string;
  name: string;
  owner: string;
  status: ProjectStatus;
  eta: string | null;
  latestUpdate: string;
  /** Empty string when nothing is blocking. */
  blocker: string;
  link: string | null;
}

export interface HomeSnapshot {
  generatedAt: string;
  businesses: BusinessPulse[];
  needs: NeedItem[];
  projects: Project[];
  /** Null when the viewer may not see costs. */
  costs: CostsSnapshot | null;
}

export type CostCategory = 'ai' | 'tools' | 'data';

/** Dollars per category. */
export type CostSplit = Record<CostCategory, number>;

export interface CostLineItem {
  id: string;
  label: string;
  category: CostCategory;
  week: number;
  mtd: number;
}

export interface CostOutput {
  key: string;
  label: string;
  /** Singular noun for "cost per ...", e.g. "booked call". */
  unit: string;
  week: number;
  mtd: number;
}

export type TrendDirection = 'up' | 'down' | 'flat';

export interface CostTeam {
  key: string;
  name: string;
  line: string;
  weekSpend: CostSplit;
  mtdSpend: CostSplit;
  lineItems: CostLineItem[];
  outputs: CostOutput[];
  /** Key of the output used for the headline cost per output; null when the team has none. */
  primaryOutput: string | null;
  /** Total spend last week, for the trend. */
  previousWeekSpend: number;
  /** Primary output last week, for the trend. */
  previousWeekPrimaryOutput: number;
}

export interface CostsSnapshot {
  generatedAt: string;
  monthLabel: string;
  teams: CostTeam[];
}

export type PipelineStageKey =
  | 'discovered'
  | 'qualified'
  | 'owner_found'
  | 'email_verified'
  | 'contacted'
  | 'replied'
  | 'booked';

export interface PipelineStage {
  key: PipelineStageKey;
  label: string;
  count: number;
}

export interface Prospect {
  id: string;
  company: string;
  place: string;
  stage: PipelineStageKey;
  score: number;
  updatedAt: string;
}

export interface Campaign {
  id: string;
  name: string;
  status: 'sending' | 'paused' | 'draft';
  sent: number;
  opened: number;
  replied: number;
  queued: number;
}

export type ReplyTone = 'interested' | 'question' | 'not_now' | 'out_of_office';

export interface Reply {
  id: string;
  from: string;
  company: string;
  tone: ReplyTone;
  preview: string;
  receivedAt: string;
  handled: boolean;
}

export interface RadarSnapshot {
  generatedAt: string;
  today: { discovered: number; contacted: number; replies: number; booked: number };
  stages: PipelineStage[];
  prospects: Prospect[];
  campaigns: Campaign[];
  sending: { dailyCap: number; sentToday: number; inboxesHealthy: number; inboxesTotal: number };
  replies: Reply[];
}

export interface KansoDataSource {
  readonly name: string;
  getHome(now?: Date): Promise<HomeSnapshot>;
  getRadar(now?: Date): Promise<RadarSnapshot>;
  getCosts(now?: Date): Promise<CostsSnapshot>;
  getCostTeam(key: string, now?: Date): Promise<CostTeam | null>;
  getBusiness(key: string, now?: Date): Promise<BusinessPulse | null>;
}

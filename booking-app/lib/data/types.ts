/**
 * Shapes the Command Center, RADAR and every executive screen render.
 *
 * Screens depend only on these types and on KansoDataSource. To read live
 * Supabase data, add a source in lib/data/index.mjs that returns the same
 * shapes; no screen changes.
 */

export type HealthStatus = 'green' | 'yellow' | 'red' | 'unset';

export type NeedStatus = 'open' | 'done';

export interface DecisionAction {
  key: string;
  label: string;
  tone: 'primary' | 'quiet' | 'danger';
}

/** A decision waiting on Steve. Buttons resolve it in place; Phase 2 writes a decision record for Donna. */
export interface NeedItem {
  id: string;
  /** Business or team it belongs to, e.g. "RADAR". */
  business: string;
  title: string;
  /** One line of context. */
  detail: string;
  /** Dollars at stake, when there is a number. */
  valueUsd: number | null;
  status: NeedStatus;
  /** Label of the action Steve took, for a resolved item. */
  outcome: string | null;
  createdAt: string;
  dueAt: string | null;
  href: string | null;
  actions: DecisionAction[];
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
  /** Dollars spent so far; null when not tracked. */
  costToDate: number | null;
  link: string | null;
}

export interface ProjectsSnapshot {
  generatedAt: string;
  projects: Project[];
}

export interface KpiTile {
  key: string;
  label: string;
  value: number;
  kind: 'money' | 'count';
  note: string;
  /** 0 to 1 when the tile measures against a limit, otherwise null. */
  progress: number | null;
}

export interface BigThreeItem {
  id: string;
  title: string;
  why: string;
  valueUsd: number | null;
  href: string | null;
}

export interface BusinessHealthRow {
  key: string;
  name: string;
  href: string;
  status: HealthStatus;
  line: string;
}

export type IncomeStage = 'Planning' | 'Experiment' | 'Development' | 'Live';

export interface IncomeEngine {
  id: string;
  name: string;
  stage: IncomeStage;
  netThisMonth: number;
}

export interface IncomePhase {
  id: string;
  label: string;
  detail: string;
  /** Monthly net income that completes the phase. */
  monthlyTarget: number;
}

export interface IncomeTracker {
  monthLabel: string;
  netThisMonth: number;
  goalMonthly: number;
  phases: IncomePhase[];
  engines: IncomeEngine[];
}

/** The decision-first part of Home. Null when the viewer lacks the Command Center permission. */
export interface Executive {
  kpis: KpiTile[];
  bigThree: BigThreeItem[];
  health: BusinessHealthRow[];
  briefing: { text: string; readyForReview: number; movingWithoutYou: number };
  income: IncomeTracker;
}

export interface HomeSnapshot {
  generatedAt: string;
  needs: NeedItem[];
  executive: Executive | null;
}

export type CommissionStatus = 'received' | 'outstanding';

export interface Commission {
  id: string;
  brand: string;
  amount: number;
  status: CommissionStatus;
  /** Received date, or expected wire date when outstanding. */
  date: string;
}

export interface CloseDeal {
  id: string;
  brand: string;
  candidate: string;
  commission: number;
  stage: string;
  expectedClose: string;
}

export interface RevenueSnapshot {
  generatedAt: string;
  monthLabel: string;
  targetMonthly: number;
  receivedMtd: number;
  commissions: Commission[];
  deals: CloseDeal[];
  /** Projected income over the next 30, 60 and 90 days. */
  projections: Array<{ days: 30 | 60 | 90; amount: number }>;
}

export type ExperimentStage = 'Planning' | 'Development' | 'Experiment';
export type ExperimentDecision = 'scale' | 'continue' | 'kill';

export interface Experiment {
  id: string;
  name: string;
  stage: ExperimentStage;
  hypothesis: string;
  successCriteria: string;
  budget: number;
  spent: number;
  deadline: string;
  /** Donna's recommendation; null when it is too early to say. */
  recommendation: ExperimentDecision | null;
}

export interface ExperimentsSnapshot {
  generatedAt: string;
  experiments: Experiment[];
}

export interface AiEmployee {
  id: string;
  name: string;
  role: string;
  accomplished: string;
  /** What the employee produced; unit is the singular noun for "cost per ...". */
  output: { label: string; unit: string; value: number };
  /** Dollars this week. */
  weekCost: number;
  assignment: string;
  lastMeaningfulActivityAt: string;
  blocked: boolean;
  blockedReason: string;
}

export interface WorkforceSnapshot {
  generatedAt: string;
  employees: AiEmployee[];
}

export type WatchKind = 'quiet_candidate' | 'unanswered_email' | 'overdue_payment' | 'stalled_project' | 'missed_followup' | 'waiting_on_steve';

export interface WatchItem {
  id: string;
  kind: WatchKind;
  title: string;
  detail: string;
  valueUsd: number | null;
  ageDays: number;
  href: string | null;
}

export interface WatchdogSnapshot {
  generatedAt: string;
  items: WatchItem[];
}

export type IdeaSource = 'idea' | 'video' | 'transcript' | 'observation';
export type IdeaStatus = 'Parked' | 'Researching' | 'Promoted';

export interface Idea {
  id: string;
  title: string;
  source: IdeaSource;
  /** Donna's category. */
  category: string;
  status: IdeaStatus;
  note: string;
  capturedAt: string;
}

export interface IdeasSnapshot {
  generatedAt: string;
  ideas: Idea[];
}

export interface RecoveryCase {
  id: string;
  name: string;
  stage: string;
  valueUsd: number;
  nextStep: string;
}

export interface RecoverySnapshot {
  generatedAt: string;
  recoveredMtd: number;
  atRisk: number;
  cqOutstanding: number;
  noShowsToReschedule: number;
  cases: RecoveryCase[];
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
  getProjects(now?: Date): Promise<ProjectsSnapshot>;
  getRevenue(now?: Date): Promise<RevenueSnapshot>;
  getExperiments(now?: Date): Promise<ExperimentsSnapshot>;
  getWorkforce(now?: Date): Promise<WorkforceSnapshot>;
  getWatchdog(now?: Date): Promise<WatchdogSnapshot>;
  getIdeas(now?: Date): Promise<IdeasSnapshot>;
  getRecovery(now?: Date): Promise<RecoverySnapshot>;
}

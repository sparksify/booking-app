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

export interface HomeSnapshot {
  generatedAt: string;
  businesses: BusinessPulse[];
  needs: NeedItem[];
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
  getBusiness(key: string, now?: Date): Promise<BusinessPulse | null>;
}

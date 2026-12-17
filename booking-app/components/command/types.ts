export type CommandStatus = 'on_track' | 'watch' | 'paused' | 'done';
export type ItemStatus = 'open' | 'answered';
export type ActivityKind = 'update' | 'deliverable' | 'decision';

export interface CommandAgentRef {
  id: string;
  name: string;
  role: string;
  roleOnProject: string;
  currentWork: string;
  lastActiveAt: string | null;
}

export interface CommandProjectRef {
  id: string;
  name: string;
}

export interface CommandProject {
  id: string;
  name: string;
  summary: string;
  goal: string;
  status: CommandStatus;
  statusLabel: string;
  ownerAgentId: string | null;
  ownerName: string | null;
  nextMilestone: string;
  nextDueAt: string | null;
  blocked: boolean;
  blockedReason: string;
  agents: CommandAgentRef[];
}

export interface CommandAgent {
  id: string;
  name: string;
  role: string;
  currentWork: string;
  lastActiveAt: string | null;
  projects: CommandProjectRef[];
}

export interface CommandItem {
  id: string;
  projectId: string;
  projectName: string;
  ask: string;
  recommendation: string;
  status: ItemStatus;
  raisedAt: string;
  href: string | null;
  answer: string;
}

export interface CommandActivity {
  id: string;
  projectId: string | null;
  projectName: string;
  agentId: string | null;
  agentName: string;
  kind: ActivityKind;
  title: string;
  detail: string;
  href: string | null;
  occurredAt: string;
}

export interface CommandDocument {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  type: string;
  typeLabel: string;
  href: string;
  docDate: string | null;
}

export interface CommandSnapshot {
  sample: boolean;
  generatedAt: string;
  projects: CommandProject[];
  agents: CommandAgent[];
  items: CommandItem[];
  activity: CommandActivity[];
  documents: CommandDocument[];
}

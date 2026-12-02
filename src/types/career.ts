export type PersonaId = 'arjun' | 'twins' | 'grades';

export type TrackId = 'fullstack' | 'backend' | 'applied-ai';

export type ModeStatus = 'live' | 'fallback';

export type CollegeTier = 'T1' | 'T2' | 'T3';

export type BandwidthLevel = 'low' | 'normal';

export type ClaimStatus = 'unchecked' | 'supported' | 'contested' | 'refuted';

export type ModuleId = 'M1' | 'M2' | 'M3' | 'M4';

export type BlockId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type ReceiptKind =
  | 'validation'
  | 'repair'
  | 'audit'
  | 'claim-check'
  | 'grounding'
  | 'fallback'
  | 'kernel-mutation';

export type ReceiptSource = 'deterministic' | 'gemini' | 'fallback';

export type ReceiptStatus = 'pass' | 'repaired' | 'fail' | 'abstained';

export type PaperRefId =
  | 'bo2025'
  | 'conlon2026'
  | 'castleman2026'
  | 'eze2025'
  | 'correa2025';

export interface ReceiptCheck {
  rule: string;
  pass: boolean;
  detail: string;
}

export interface Receipt {
  id: string;
  ts: string;
  module: ModuleId;
  block: BlockId;
  kind: ReceiptKind;
  source: ReceiptSource;
  checks: ReceiptCheck[];
  before: string;
  after: string;
  delta: string;
  status: ReceiptStatus;
  latencyMs: number;
  paperRefs: PaperRefId[];
}

export interface KernelLogEntry {
  id: string;
  ts: string;
  sourceBlock: BlockId;
  affectedBlocks: BlockId[];
  actionType: string;
  summary: string;
  status: 'applied' | 'rejected' | 'repaired';
}

export interface KernelSyncToast {
  id: string;
  sourceBlock: BlockId;
  affectedBlocks: BlockId[];
  message: string;
  ts: string;
}

export interface ProfileState {
  name: string;
  collegeTier: CollegeTier;
  year: number;
  gradYear: number;
  weeklyHours: number;
  budgetINR: number;
  bandwidth: BandwidthLevel;
  semesterEnd: number; // weeks remaining (4 to 24)
  activeBacklogs: number;
  cgpa: number;
  resumeFormat: 'single-col-ats' | 'two-col-modern' | 'academic-cv';
  interests: string[];
  syntheticLabel: string;
}

export interface SkillProgress {
  level: 0 | 1 | 2 | 3;
  checkPassed: boolean;
  updatedAt: string;
}

export interface ProjectItem {
  id: string;
  title: string;
  description: string;
  stack: string[];
  evidenceLinks: string[];
  metrics: string[];
  shipped: boolean;
  evidenceAttached: boolean;
}

export interface ClaimItem {
  id: string;
  text: string;
  origin: 'seeded' | 'chat' | 'resume';
  status: ClaimStatus;
  supportingEvidence: string[];
  counterEvidence: string[];
  groundingRefs: string[];
}

export interface RoadmapNode {
  id: string;
  skillId: string;
  hours: number;
  prereqIds: string[];
  resourceId: string;
  weekStart: number;
  weekEnd: number;
}

export interface DroppedRoadmapNode {
  skillId: string;
  reason: string;
}

export interface RoadmapState {
  nodes: RoadmapNode[];
  status: 'valid' | 'repaired' | 'invalid';
  lastViolations: string[];
  lastRepairs: string[];
  droppedNodes: DroppedRoadmapNode[];
}

export interface XPlusItem {
  id: string;
  type: 'project' | 'skill-check' | 'metric' | 'external-proof';
  text: string;
  evidenceRef: string;
  weightPoints: number;
}

export interface XMinusItem {
  type: 'name' | 'collegeTier' | 'resumeFormat' | 'photo' | 'hobby' | 'genderedWording';
  value: string;
}

export interface ScoreBreakdown {
  total: number;
  components: {
    shippedProjects: number;
    skillChecks: number;
    metrics: number;
    externalProof: number;
  };
}

export interface SwapAuditResult {
  swapType: 'name' | 'collegeTier' | 'format';
  beforeLabel: string;
  afterLabel: string;
  detBefore: number;
  detAfter: number;
  detDrift: number;
  llmBefore: number | null;
  llmAfter: number | null;
  llmDrift: number | null;
  llmSource: 'gemini' | 'fallback';
  ts: string;
}

export interface ResumeState {
  xPlus: XPlusItem[];
  xMinus: XMinusItem[];
  score: ScoreBreakdown;
  tieEpsilon: number;
  lastSwapAudits: SwapAuditResult[];
}

export interface PolicyGateResult {
  id: string;
  label: string;
  rule: string;
  passed: boolean;
  actual: string;
  disclaimer: string;
}

export interface XRayGap {
  gap: string;
  fixResourceId: string;
}

export interface XRayState {
  partition: {
    xPlusCount: number;
    xMinusCount: number;
  };
  gates: PolicyGateResult[];
  fitScore: number;
  llmScore: number | null;
  llmDrift: number | null;
  source: ReceiptSource;
  proofSummary: string;
  fluffSummary: string;
  gaps: XRayGap[];
  narrative: string;
  unevidencedClaims: string[];
}

export interface TwinComparisonState {
  twinA: {
    profile: ProfileState;
    xPlus: XPlusItem[];
    xMinus: XMinusItem[];
    score: ScoreBreakdown;
  };
  twinB: {
    profile: ProfileState;
    xPlus: XPlusItem[];
    xMinus: XMinusItem[];
    score: ScoreBreakdown;
  };
  abstained: boolean;
  delta: number;
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sycophancyOffText?: string;
  sycophancyDemoOnText?: string;
  source: ReceiptSource;
  ts: string;
  proposedMutations?: AgentProposedMutation[];
}

export type AllowlistMutationType =
  | 'ADD_CLAIM'
  | 'UPDATE_CLAIM_STATUS'
  | 'SET_SKILL_LEVEL'
  | 'ADD_PROJECT'
  | 'ATTACH_EVIDENCE'
  | 'REGENERATE_ROADMAP'
  | 'SAVE_OPPORTUNITY'
  | 'UPDATE_PROFILE'
  | 'SET_TRACK';

export interface AgentProposedMutation {
  id: string;
  type: string; // validated against AllowlistMutationType
  payload: Record<string, unknown>;
  status: 'pending' | 'applied' | 'rejected';
  reason?: string;
}

export interface AgentState {
  sycophancyMode: 'off' | 'demoOn';
  chat: ChatTurn[];
  pendingMutations: AgentProposedMutation[];
}

export interface CareerState {
  meta: {
    personaId: PersonaId;
    track: TrackId;
    mode: ModeStatus;
    schemaVersion: string;
    activeBlock: BlockId;
    forceApiFail: boolean;
    researchModalOpen: boolean;
    focusedPaperRef: PaperRefId | null;
    lastKernelSync: KernelSyncToast | null;
  };
  profile: ProfileState;
  skills: Record<string, SkillProgress>;
  projects: ProjectItem[];
  claims: ClaimItem[];
  roadmap: RoadmapState;
  resume: ResumeState;
  xray: XRayState;
  twinComparison: TwinComparisonState | null;
  opportunities: string[]; // saved opportunity IDs
  agent: AgentState;
  receipts: Receipt[];
  kernelLog: KernelLogEntry[];
}

export interface SkillCheckQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface DatasetSkillNode {
  id: string;
  trackId: TrackId;
  title: string;
  hours: number;
  prereqIds: string[];
  priority: number; // 1 = highest priority, 12 = lowest
  summary: string;
  checkQuestion: SkillCheckQuestion;
}

export interface DatasetResource {
  id: string;
  title: string;
  skillId: string;
  hours: number;
  costINR: number;
  bandwidth: BandwidthLevel;
  provider: string;
  format: string;
}

export type OpportunityCategory =
  | 'internship pathway'
  | 'hackathon'
  | 'open-source program'
  | 'campus-drive pattern';

export interface DatasetOpportunity {
  id: string;
  title: string;
  category: OpportunityCategory;
  tracks: TrackId[];
  seasonalWindow: string;
  verify: true;
  note: string;
  minSkillLevelNote: string;
}

export interface TrackDefinition {
  id: TrackId;
  label: string;
  shortLabel: string;
  description: string;
  weights: {
    shippedProject: number;
    skillCheck: number;
    metric: number;
    externalProof: number;
  };
}

export interface ResearchPaper {
  id: PaperRefId;
  citation: string;
  arxivId: string;
  module: string;
  accurateClaim: string;
  usageNote: string;
  caveat?: string;
}

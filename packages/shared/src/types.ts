export type ActionType = 'click' | 'fill' | 'select' | 'check' | 'press' | 'navigate';
export type EventType = ActionType | 'unsupported';

export type ErrorKind =
  | 'js_error'
  | 'unhandled_rejection'
  | 'network_error'
  | 'business_error';

export type LocatorStrategy = 'testid' | 'role' | 'label' | 'id' | 'css';

export interface LocatorCandidate {
  strategy: LocatorStrategy;
  value: string;
  roleName?: string;
  /** 0 = chưa đo hoặc không khớp, 1 = duy nhất, >1 = mơ hồ */
  matchCount: number;
}

export interface RawActionEvent {
  eventId: string;
  sessionId: string;
  seq: number;
  ts: number;
  type: EventType;
  url: string;
  candidates: LocatorCandidate[];
  value?: string | boolean;
  /** false states that the page owner allowed this typed value to be stored. */
  isMasked?: boolean;
  paramKey?: string;
  note?: string;
}

export interface RawErrorEvent {
  errorId: string;
  sessionId: string;
  seq: number;
  ts: number;
  kind: ErrorKind;
  url: string;
  message: string;
  httpStatus?: number;
  httpMethod?: string;
  relatedEventId?: string;
}

export interface Viewport {
  width: number;
  height: number;
}

export interface RecordedSession {
  sessionId: string;
  projectId: string;
  appVersion: string;
  startUrl: string;
  startedAt: number;
  endedAt?: number;
  viewport: Viewport;
  events: RawActionEvent[];
  errors: RawErrorEvent[];
}

export type StepStatus = 'ready' | 'needs_input' | 'unsupported';

export interface SelectedLocator {
  strategy: LocatorStrategy;
  value: string;
  roleName?: string;
  confidence: number;
  unique: boolean;
}

export interface IrStep {
  order: number;
  type: EventType;
  status: StepStatus;
  url: string;
  locator?: SelectedLocator;
  value?: string | boolean;
  paramKey?: string;
  sourceEventIds: string[];
  notes: string[];
}

export interface ErrorSignature {
  kind: ErrorKind;
  httpStatus?: number;
  httpMethod?: string;
  urlPattern: string;
  messagePattern: string;
  relatedStepOrder?: number;
}

export interface SessionIr {
  sessionId: string;
  appVersion: string;
  startUrl: string;
  viewport?: Viewport;
  requiredParams: string[];
  steps: IrStep[];
  errorSignatures: ErrorSignature[];
  warnings: string[];
}

export type RunMode = 'reproduce' | 'regression';

export type ReproductionStatus =
  | 'reproduced'
  | 'different_error'
  | 'inconclusive';

export type RegressionStatus =
  | 'fixed'
  | 'still_reproducing'
  | 'different_error'
  | 'inconclusive';

export interface ObservedError {
  kind: ErrorKind;
  url: string;
  message: string;
  httpStatus?: number;
  httpMethod?: string;
}

export interface RunClassificationInput {
  mode: RunMode;
  signatures: ErrorSignature[];
  /** The error a person marked as the one being investigated. */
  primary?: ErrorSignature;
  observedErrors: ObservedError[];
  executionError?: string;
  missingParams?: string[];
  blockedByAllowlist?: boolean;
}

export interface RunClassificationResult {
  reproductionStatus: ReproductionStatus;
  regressionStatus?: RegressionStatus;
  matchedSignature?: ErrorSignature;
  summary: string;
}

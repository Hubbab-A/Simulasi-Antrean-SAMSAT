import type {
  PassStatus,
  QueueTimeSeriesPoint,
  ReplicationResult,
  ScenarioId,
} from '../sim';

export interface ConfidenceInterval {
  mean: number;
  sd: number;
  halfWidth: number;
  ciLow: number;
  ciHigh: number;
  n: number;
}

export interface CompactReplicationRow {
  scenario: ScenarioId;
  replicationIndex: number;
  seed: number;
  countersPerStage: number[];
  bottleneckStage: number;
  avgTotalWaitTime: number;
  p90TotalWaitTime: number;
  avgTimeInSystem: number;
  maxQueueLengthPerStage: number[];
  peakQueueTime: number;
  utilizationPeakPerStage: number[];
  utilizationPerStage: number[];
  throughput: number;
  overtime: number;
  pctWaitWithin20Min: number;
  initialCount: number;
  arrivedAfterOpenCount: number;
  totalEnteredCount: number;
  inSystemAtEndCount: number;
  passStatus: PassStatus;
  failReasons: string[];
  warnings: string[];
}

export interface MeanQueueSeriesPoint {
  time: number;
  totalQueue: number;
  queues: number[];
}

export interface ScenarioAnalysisSummary {
  scenario: ScenarioId;
  countersPerStage: number[];
  totalCounters: number;
  hasDynamicPeakCounter: boolean;
  replications: number;
  wqAvg: ConfidenceInterval;
  wqP90: ConfidenceInterval;
  timeInSystem: ConfidenceInterval;
  maxQueuePerStage: ConfidenceInterval[];
  utilizationPeakPerStage: ConfidenceInterval[];
  utilizationDailyPerStage: ConfidenceInterval[];
  throughput: ConfidenceInterval;
  overtime: ConfidenceInterval;
  pctWaitWithin20Min: ConfidenceInterval;
  passStatus: PassStatus;
  failReasons: string[];
  warnings: string[];
  passingReplicationCount: number;
  passRatePercent: number;
  bottleneckStage: number;
  meanQueueSeries: MeanQueueSeriesPoint[];
  replicationWqValues: number[];
}

export interface PairedTestMetric {
  meanDiff: number;
  sdDiff: number;
  seDiff: number;
  ciLow: number;
  ciHigh: number;
  tStat: number;
  df: number;
  pValue: number;
  significantBonferroni: boolean;
}

export interface PairedComparisonResult {
  scenario: ScenarioId;
  baselineScenario: ScenarioId;
  bottleneckStageCompared: number;
  wqDiff: PairedTestMetric;
  bottleneckPeakUtilDiff: PairedTestMetric;
}

export interface ScenarioExperimentBundle {
  arrivalMultiplier: number;
  replications: number;
  baseSeed: number;
  baselineCounters: number[];
  bottleneckStageA: number;
  summaries: ScenarioAnalysisSummary[];
  pairedTests: PairedComparisonResult[];
  bestScenarioId: ScenarioId | null;
  closestScenarioId: ScenarioId | null;
  replicationRows: CompactReplicationRow[];
}

export interface MinConfigCandidate {
  counters: [number, number, number];
  totalCounters: number;
  meanAvgWait: number;
  ciHalfWidthWait: number;
  meanP90Wait: number;
  meanPeakUtilPerStage: [number, number, number];
  meanDailyUtilPerStage: [number, number, number];
  passStatus: PassStatus;
  failReasons: string[];
  warnings: string[];
  passingReplicationCount: number;
  passRatePercent: number;
  feasible: boolean;
}

export interface MinConfigSearchResult {
  replications: number;
  baseSeed: number;
  totalTested: number;
  feasibleCount: number;
  bestMinimum: MinConfigCandidate | null;
  top10Feasible: MinConfigCandidate[];
  allCandidates: MinConfigCandidate[];
}

export interface VerificationCheckItem {
  id: string;
  title: string;
  passed: boolean;
  summary: string;
  details: string;
}

export type WorkerRequest =
  | {
      type: 'RUN_SCENARIOS';
      replications: number;
      baseSeed: number;
      scenarios: ScenarioId[];
      baselineCounters: [number, number, number];
      arrivalMultiplier: number;
    }
  | {
      type: 'FIND_MIN_CONFIG';
      replications: number;
      baseSeed: number;
    }
  | {
      type: 'RUN_VERIFICATION';
    };

export type WorkerResponse =
  | {
      type: 'PROGRESS';
      task: WorkerRequest['type'];
      completed: number;
      total: number;
      label: string;
    }
  | {
      type: 'SCENARIOS_DONE';
      bundle: ScenarioExperimentBundle;
    }
  | {
      type: 'MIN_CONFIG_DONE';
      result: MinConfigSearchResult;
    }
  | {
      type: 'VERIFICATION_DONE';
      checks: VerificationCheckItem[];
    }
  | {
      type: 'ERROR';
      message: string;
    };

export function toCompactReplicationRow(
  r: ReplicationResult,
  replicationIndex: number,
): CompactReplicationRow {
  return {
    scenario: r.scenario,
    replicationIndex,
    seed: r.seed,
    countersPerStage: [...r.countersPerStage],
    bottleneckStage: r.bottleneckStage,
    avgTotalWaitTime: r.avgTotalWaitTime,
    p90TotalWaitTime: r.p90TotalWaitTime,
    avgTimeInSystem: r.avgTimeInSystem,
    maxQueueLengthPerStage: [...r.maxQueueLengthPerStage],
    peakQueueTime: r.peakQueueTime,
    utilizationPeakPerStage: [...r.utilizationPeakPerStage],
    utilizationPerStage: [...r.utilizationPerStage],
    throughput: r.throughput,
    overtime: r.overtime,
    pctWaitWithin20Min: r.pctWaitWithin20Min,
    initialCount: r.initialCount,
    arrivedAfterOpenCount: r.arrivedAfterOpenCount,
    totalEnteredCount: r.totalEnteredCount,
    inSystemAtEndCount: r.inSystemAtEndCount,
    passStatus: r.passStatus,
    failReasons: [...r.failReasons],
    warnings: [...r.warnings],
  };
}

export type { QueueTimeSeriesPoint };

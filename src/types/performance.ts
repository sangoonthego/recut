export interface PerformancePoint {
  time: number;
  retention: number;
  engagement: number;
  ctr: number;
  completion: number;
  conversion: number;
}

export interface PerformanceData {
  campaignSummary: CampaignSummary;
  timeseries: PerformancePoint[];
  weakRegions: WeakRegion[];
  benchmarks: BenchmarkRow[];
  segmentPerformance: SegmentPerformanceRow[];
}

export interface CampaignSummary {
  brand: string;
  product: string;
  spend: number;
  impressions: number;
  ctr: number;
  cpa: number;
  purchases: number;
}

export interface WeakRegion {
  id: string;
  segment: string;
  timeRange: string;
  startTime: number;
  endTime: number;
  entryRetention: number;
  exitRetention: number;
  retentionDrop: number;
  meanEngagement: number;
  engagementBenchmarkDelta: number;
  segmentCtr: number;
  ctrBenchmarkDelta: number;
}

export interface BenchmarkRow {
  metric: string;
  value: number;
  benchmark: number;
  unit: string;
}

export interface SegmentPerformanceRow {
  segment: string;
  retention: number;
  ctr: number;
  completion: number;
  conversion: number;
  status: 'good' | 'weak' | 'neutral';
}

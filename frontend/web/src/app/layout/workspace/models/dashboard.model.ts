export interface DashboardVm {

  user: DashboardUserVm;

  system: DashboardSystemVm;

  market: DashboardMarketVm;

  portfolio: DashboardPortfolioVm;

  ai: DashboardAiVm;

  alerts: DashboardAlertVm[];

  timeline: DashboardTimelineVm[];

  knowledge: DashboardKnowledgeVm;
}


export interface DashboardUserVm {

  displayName: string;

  workspaceName: string;

}


export interface DashboardSystemVm {

  status: 'online' | 'degraded' | 'offline';

  lastSynchronizedAt: string | null;

  backendStatus?: 'online' | 'degraded' | 'offline';

  marketEngineStatus?: 'online' | 'degraded' | 'offline';

  knowledgeEngineStatus?: 'online' | 'degraded' | 'offline';
}


export interface DashboardMarketVm {

  marketStatus:
    | 'open'
    | 'closed'
    | 'pre_open'
    | 'post_market'
    | 'unknown';

  sentiment?:
    | 'bullish'
    | 'bearish'
    | 'neutral'
    | 'mixed'
    | 'unknown';
}


export interface DashboardPortfolioVm {

  totalValue?: number;

  todayPnl?: number;

  overallReturnPercent?: number;

  riskScore?: number;
}


export interface DashboardAiVm {

  status:
    | 'ready'
    | 'processing'
    | 'degraded'
    | 'offline';

  confidencePercent?: number;

  summary?: string;
}


export interface DashboardAlertVm {

  id: string;

  title: string;

  severity:
    | 'info'
    | 'low'
    | 'medium'
    | 'high'
    | 'critical';

  createdAt: string;
}


export interface DashboardTimelineVm {

  id: string;

  title: string;

  timestamp: string;

  category: string;
}


export interface DashboardKnowledgeVm {

  correlationsDetected?: number;

  activeEntities?: number;

  lastUpdatedAt?: string | null;
}
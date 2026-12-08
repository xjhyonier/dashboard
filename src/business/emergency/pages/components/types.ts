// ─────────────────────────────────────────────
// 类型定义
// ─────────────────────────────────────────────
import type { Enterprise10D } from '../mock/station-chief-v2'

export type SortDirection = 'asc' | 'desc' | null
export type RiskLevel = 'all' | 'major' | 'high' | 'medium' | 'low'
// 多选风险等级筛选用（不含 'all'，空数组表示全部）
export type RiskLevelValue = 'major' | 'high' | 'medium' | 'low'
export type TimeRange = 'week' | 'month' | 'quarter' | 'year' | 'custom' | 'prevMonth' | 'prevQuarter'

export interface SortState<T> {
  key: keyof T | null
  direction: SortDirection
}

export interface SortableThProps {
  label: string
  sortKey: string
  sort: SortState<Enterprise10D>
  onSort: (key: string) => void
}

// 隐患维度跳转参数
export interface HazardNavigateParams {
  teamName?: string        // 按工作组筛选
  enterpriseName?: string  // 按企业筛选
  enterpriseIds?: string[] // 按企业ID列表筛选（任务关联企业）
  expertName?: string      // 按专家筛选
  riskLevel?: RiskLevel   // 按风险等级筛选
  status?: string         // 按状态筛选
}

export type EntityType = 'all' | 'production' | 'venue'

export interface DutyDimensionProps {
  dateRange: { start: string; end: string }
  riskLevels: RiskLevelValue[]
  timeRange: TimeRange
  selectedKpi: string | null
  setSelectedKpi: (k: string | null) => void
  onNavigateToHazard?: (params: HazardNavigateParams) => void
  onNavigateToState?: (params: { teamName?: string; riskLevel?: RiskLevel }) => void
  filterEntityType?: EntityType
}

export interface DimensionTableProps {
  title: string
  data: {
    id: string
    name: string
    enterpriseCount: number
    hazardFound: number
    hazardSerious: number
    hazardClosed: number
    closureRate: number
    overdue: number
    inProgress: number
  }[]
  keyword: string
  onKeywordChange: (v: string) => void
  keywordPlaceholder: string
}

export interface StateDimensionProps {
  dateRange: { start: string; end: string }
  timeRange: TimeRange
  navigateParams?: {
    teamName?: string
    enterpriseName?: string
    expertName?: string
    riskLevel?: RiskLevel
  }
  filterEntityType?: EntityType
  /** 企业场所分类筛选：'all' 或 综合体/园区/承租企业/承租商户/一般企业/场所 */
  placeCategory?: string
}

export interface HazardDimensionProps {
  dateRange: { start: string; end: string }
  riskLevel: RiskLevel
  timeRange: TimeRange
  selectedKpi: string | null
  setSelectedKpi: (k: string | null) => void
  // 导航参数（从其他维度跳转过来时携带的筛选条件）
  navigateParams?: HazardNavigateParams
  filterEntityType?: EntityType
  // 嵌入模式：由外部页面（如检查及隐患数据）传入隐患等级筛选并隐藏内部等级筛选器
  externalLevelFilter?: string
  embedded?: boolean
}

export interface IndustryDimensionProps {
  dateRange: { start: string; end: string }
  riskLevel: RiskLevel
  timeRange: TimeRange
  selectedKpi: string | null
  filterEntityType?: EntityType
}

export interface SpecialDimensionProps {
  dateRange: { start: string; end: string }
  riskLevels: RiskLevelValue[]
  timeRange: TimeRange
  selectedKpi: string | null
  onNavigateToHazard?: (params: HazardNavigateParams) => void
  filterEntityType?: EntityType
}

export type Dimension = 'duty' | 'daily' | 'industry' | 'special' | 'state' | 'hazard' | 'trend' | 'yuzhi'

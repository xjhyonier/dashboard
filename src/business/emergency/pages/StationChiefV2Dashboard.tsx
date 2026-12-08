import { useState, useMemo, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../../components/layout/PageHeader'
import type { Dimension, HazardNavigateParams, RiskLevel, RiskLevelValue } from './components/types'

import { DutyDimension } from './components/DutyDimension'
import { DailySupervisionDimension } from './components/DailySupervisionDimension'
import { StateDimension } from './components/StateDimension'
import { SpecialDimension } from './components/SpecialDimension'
import { ExpertTodoTrendChart, SelfCheckTrendChart } from './components/TrendCharts'
import { YuzhiSyncDimension } from './components/YuzhiSyncDimension'
import { YuzhiSyncDashboard } from './YuzhiSyncDashboard'
import { AiGlassesDashboard } from './AiGlassesDashboard'
import { ChaxuanYitiDashboard } from './ChaxuanYitiDashboard'

import { initDatabase, getWorkGroups, getHazards, getEnterpriseStats, getExperts, getEnterprises } from '../../../db'
import type { WorkGroup, Hazard, Expert, Enterprise } from '../../../db/types'

const VALID_DIMENSIONS: Dimension[] = ['industry', 'state', 'hazard', 'trend', 'yuzhi']

// 顶级页面标识
type TopLevelPage = 'station' | 'duty' | 'state' | 'yuzhi' | 'yuzhi-sync' | 'ai-glasses' | 'chaxuan-yiti'

// 日常监管筛选下拉统一样式
const dailySelectStyle = (active: boolean): React.CSSProperties => ({
  padding: '2px 8px',
  border: '1px solid #D1D5DB',
  borderRadius: 4,
  fontSize: 12,
  color: active ? '#4F46E5' : '#6B7280',
  background: 'white',
  outline: 'none',
})

// 顶级页签竖向导航按钮样式
const topNavBtnStyle = (active: boolean): React.CSSProperties => ({
  display: 'block',
  width: '100%',
  padding: '11px 16px',
  border: 'none',
  borderLeft: active ? '3px solid #4F46E5' : '3px solid transparent',
  textAlign: 'left',
  background: active ? '#EEF2FF' : 'transparent',
  color: active ? '#4F46E5' : '#6B7280',
  cursor: 'pointer',
  fontSize: 14,
  fontWeight: active ? 700 : 500,
  whiteSpace: 'nowrap',
})

// 日期工具
const TODAY = new Date()
const fmtDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const fmtMonth = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

const weekDay = TODAY.getDay() === 0 ? 6 : TODAY.getDay() - 1  // 周一为起始（0=周一）
const weekStart = new Date(TODAY); weekStart.setDate(TODAY.getDate() - weekDay)
const weekEnd = new Date(weekStart); weekEnd.setDate(weekStart.getDate() + 6)
const monthStart = new Date(TODAY.getFullYear(), TODAY.getMonth(), 1)
const monthEnd = new Date(TODAY.getFullYear(), TODAY.getMonth() + 1, 0)
const quarterMonth = Math.floor(TODAY.getMonth() / 3) * 3
const quarterStart = new Date(TODAY.getFullYear(), quarterMonth, 1)
const quarterEnd = new Date(TODAY.getFullYear(), quarterMonth + 3, 0)
const yearStart = new Date(TODAY.getFullYear(), 0, 1)
const yearEnd = new Date(TODAY.getFullYear(), 11, 31)
// 上月
const prevMonthStart = new Date(TODAY.getFullYear(), TODAY.getMonth() - 1, 1)
const prevMonthEnd = new Date(TODAY.getFullYear(), TODAY.getMonth(), 0)
// 上季
const prevQuarterMonth = Math.floor(TODAY.getMonth() / 3) * 3 - 3
const prevQuarterYear = prevQuarterMonth < 0 ? TODAY.getFullYear() - 1 : TODAY.getFullYear()
const prevQuarterStartMonth = ((prevQuarterMonth % 12) + 12) % 12
const prevQuarterStart = new Date(prevQuarterYear, prevQuarterStartMonth, 1)
const prevQuarterEnd = new Date(prevQuarterYear, prevQuarterStartMonth + 3, 0)

type TimeRange = 'month' | 'quarter' | 'year' | 'prevMonth' | 'prevQuarter'

// ===== 检查次数明细 mock 数据 =====
interface CheckDetail {
  seq: number
  type: '远程监管' | '监督检查'
  name: string
  creditCode: string
  inspector: string
  time: string
  closed: '是' | '否'
}

const CHECK_FALLBACK_ENT_NAMES = [
  '杭州临平智造实业有限公司', '余杭良渚文化产业园管理公司', '浙江恒达机械有限公司', '杭州云栖科技股份有限公司',
  '嘉兴联运物流仓储中心', '杭州九安消防设备厂', '宁波远东化工集团', '温州康宁医养中心',
  '绍兴锦绣纺织印染', '湖州绿建新型建材', '金华小商品贸易行', '台州精密模具有限公司',
  '衢州新能源科技', '丽水生态农业开发', '舟山远洋渔业公司', '杭州数智安防工程',
  '萧山智能制造基地', '滨江互联网软件园', '拱墅商业综合体', '西湖文旅集团',
]
const CHECK_FALLBACK_INSPECTORS = ['小新', '赞赞', '仝运槐', '张杭伟', '王创达', '梁新舒', '陈涛', '段晓辉', '郑富彬', '张平水', '吴灿刚', '刘浩鑫']

function generateCheckDetails(enterpriseNames: string[], inspectorNames: string[], count = 50): CheckDetail[] {
  const ents = enterpriseNames.length ? enterpriseNames : CHECK_FALLBACK_ENT_NAMES
  const insps = inspectorNames.length ? inspectorNames : CHECK_FALLBACK_INSPECTORS
  const list: CheckDetail[] = []
  for (let i = 0; i < count; i++) {
    // 远程监管约占 62%（对应 日常监管5120 / 总8240）
    const type: CheckDetail['type'] = Math.random() < 0.62 ? '远程监管' : '监督检查'
    const name = ents[(i * 7 + 3) % ents.length]
    const creditCode = '9133' + String(Math.floor(Math.random() * 1e14)).padStart(14, '0').slice(0, 14)
    const inspector = insps[(i * 5 + 2) % insps.length]
    const day = 1 + ((i * 3) % 20)
    const hh = 8 + ((i * 7) % 10)
    const mm = (i * 13) % 60
    const time = `2026-08-${String(day).padStart(2, '0')} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
    const closed: CheckDetail['closed'] = Math.random() < 0.82 ? '是' : '否'
    list.push({ seq: i + 1, type, name, creditCode, inspector, time, closed })
  }
      return list
    }

// ===== 隐患 / 重大隐患明细 mock 数据 =====
interface HazardDetail {
  seq: number
  name: string
  creditCode: string
  description: string
  level: string
  status: string
  discoveredAt: string
  deadline: string
  overdueDays: number
}

const HAZARD_DESCS = [
  '消防通道被货物堵塞，疏散标识缺失',
  '灭火器压力不足且超期未检验',
  '电气线路私拉乱接，未穿管保护',
  '易燃物品堆放区未配置灭火器材',
  '安全出口锁闭，应急照明损坏',
  '动火作业未办理审批手续',
  '危化品仓储未落实通风防爆措施',
  '消防控制室值班人员脱岗',
  '疏散楼梯间堆放杂物影响通行',
  '油烟管道未定期清洗存在火灾隐患',
  '电动自行车违规在室内充电',
  '防火门闭门器损坏无法正常关闭',
]
const HAZARD_LEVELS = ['重大隐患', '较大隐患', '一般隐患']
const HAZARD_STATUSES = ['已整改', '整改中', '待整改', '已逾期']

function generateHazardDetails(enterpriseNames: string[], count = 50, majorOnly = false): HazardDetail[] {
  const ents = enterpriseNames.length ? enterpriseNames : CHECK_FALLBACK_ENT_NAMES
  const list: HazardDetail[] = []
  for (let i = 0; i < count; i++) {
    const name = ents[(i * 7 + 3) % ents.length]
    const creditCode = '9133' + String(Math.floor(Math.random() * 1e14)).padStart(14, '0').slice(0, 14)
    const description = HAZARD_DESCS[(i * 5 + 1) % HAZARD_DESCS.length]
    const level = majorOnly ? '重大隐患' : HAZARD_LEVELS[(i * 3) % HAZARD_LEVELS.length]
    // 重大隐患以“已整改 / 整改中”为主，普通隐患覆盖全部状态
    const status = majorOnly
      ? (HAZARD_STATUSES[(i * 2) % 2] === '待整改' ? '整改中' : HAZARD_STATUSES[(i * 2) % 2])
      : HAZARD_STATUSES[(i * 2) % HAZARD_STATUSES.length]
    const mon = ((i * 7) % 8) + 1
    const day = 1 + ((i * 3) % 24)
    const discovered = new Date(2026, mon - 1, day)
    const discoveredAt = `2026-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const dlDays = 15 + (i % 45)
    const deadlineDate = new Date(discovered)
    deadlineDate.setDate(discovered.getDate() + dlDays)
    const deadline = `${deadlineDate.getFullYear()}-${String(deadlineDate.getMonth() + 1).padStart(2, '0')}-${String(deadlineDate.getDate()).padStart(2, '0')}`
    const overdueDays = status === '已逾期' ? (1 + (i % 30)) : 0
    list.push({ seq: i + 1, name, creditCode, description, level, status, discoveredAt, deadline, overdueDays })
  }
  return list
}

// 隐患明细表通用列配置（隐患总数 / 重大隐患总数 共用）
type HazardDetailCol = {
  label: string
  key: keyof HazardDetail
  numeric?: boolean
  render?: (d: HazardDetail) => React.ReactNode
}

const HAZARD_PAGE_SIZE = 10
const hazardPageBtnStyle = (disabled: boolean): React.CSSProperties => ({
  border: '1px solid #D1D5DB',
  background: disabled ? '#F3F4F6' : 'white',
  color: disabled ? '#9CA3AF' : '#374151',
  fontSize: 12,
  borderRadius: 6,
  padding: '4px 10px',
  cursor: disabled ? 'not-allowed' : 'pointer',
})

const hazardDetailColumns: HazardDetailCol[] = [
  { label: '序号', key: 'seq', numeric: true },
  { label: '企业名称', key: 'name' },
  { label: '社会信用代码', key: 'creditCode' },
  { label: '隐患描述', key: 'description' },
  { label: '隐患等级', key: 'level', render: d => (
    <span style={{ color: d.level === '重大隐患' ? '#DC2626' : d.level === '较大隐患' ? '#D97706' : '#6B7280', fontWeight: 600 }}>{d.level}</span>
  ) },
  { label: '状态', key: 'status', render: d => (
    <span style={{ color: d.status === '已逾期' ? '#DC2626' : d.status === '已整改' ? '#059669' : '#D97706', fontWeight: 600 }}>{d.status}</span>
  ) },
  { label: '发现时间', key: 'discoveredAt' },
  { label: '整改期限', key: 'deadline' },
  { label: '逾期天数', key: 'overdueDays', numeric: true, render: d => (
    <span style={{ color: d.overdueDays > 0 ? '#DC2626' : '#9CA3AF', fontWeight: d.overdueDays > 0 ? 600 : 400 }}>{d.overdueDays}</span>
  ) },
]

function HazardDetailModal({
  title, rows, total, columns, sortKey, sortDir, onToggleSort,
  page, pages, onPage, onClose, onExport, accent,
}: {
  title: string
  rows: HazardDetail[]
  total: number
  columns: HazardDetailCol[]
  sortKey: keyof HazardDetail | null
  sortDir: 'asc' | 'desc'
  onToggleSort: (k: keyof HazardDetail) => void
  page: number
  pages: number
  onPage: (p: number) => void
  onClose: () => void
  onExport: () => void
  accent: string
}) {
  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={onClose}
    >
      <div
        style={{ background: 'white', borderRadius: 10, width: 'min(1100px, 100%)', maxHeight: '86vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderBottom: '1px solid #E5E7EB' }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>{title}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 12, color: '#6B7280' }}>共 {total} 条</span>
            <button
              onClick={onExport}
              style={{ border: `1px solid ${accent}`, background: '#EEF2FF', color: accent, fontSize: 12, fontWeight: 600, borderRadius: 6, padding: '5px 12px', cursor: 'pointer' }}
            >导出 CSV</button>
            <button onClick={onClose} style={{ border: 'none', background: 'transparent', fontSize: 20, lineHeight: 1, color: '#9CA3AF', cursor: 'pointer' }}>×</button>
          </div>
        </div>
        <div style={{ overflow: 'auto', padding: 0 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: '#F9FAFB', position: 'sticky', top: 0, zIndex: 1 }}>
                {columns.map(col => {
                  const active = sortKey === col.key
                  return (
                    <th
                      key={col.key}
                      onClick={() => onToggleSort(col.key)}
                      style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 600, color: active ? accent : '#374151', borderBottom: '2px solid #E5E7EB', whiteSpace: 'nowrap', cursor: 'pointer', userSelect: 'none' }}
                    >
                      {col.label}
                      <span style={{ marginLeft: 4, fontSize: 10, color: active ? accent : '#9CA3AF' }}>
                        {active ? (sortDir === 'asc' ? '▲' : '▼') : '⇅'}
                      </span>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((d, i) => (
                <tr key={i} style={{ background: i % 2 ? '#FFFFFF' : '#FCFCFD' }}>
                  {columns.map(col => (
                    <td
                      key={col.key}
                      style={{
                        padding: '8px 12px',
                        textAlign: col.key === 'name' || col.key === 'description' ? 'left' : 'center',
                        color: '#374151',
                        borderBottom: '1px solid #F0F0F0',
                        whiteSpace: col.key === 'description' ? 'normal' : 'nowrap',
                      }}
                    >
                      {col.render ? col.render(d) : String(d[col.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 18px', borderTop: '1px solid #E5E7EB' }}>
          <span style={{ fontSize: 12, color: '#6B7280' }}>
            第 {page + 1} / {pages} 页 · 每页 {HAZARD_PAGE_SIZE} 条
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button disabled={page <= 0} onClick={() => onPage(0)} style={hazardPageBtnStyle(page <= 0)}>首页</button>
            <button disabled={page <= 0} onClick={() => onPage(Math.max(0, page - 1))} style={hazardPageBtnStyle(page <= 0)}>上一页</button>
            {Array.from({ length: pages }, (_, p) => (
              <button
                key={p}
                onClick={() => onPage(p)}
                style={{ minWidth: 30, border: '1px solid ' + (p === page ? accent : '#D1D5DB'), background: p === page ? accent : 'white', color: p === page ? 'white' : '#374151', fontSize: 12, borderRadius: 6, padding: '4px 8px', cursor: 'pointer' }}
              >{p + 1}</button>
            ))}
            <button disabled={page >= pages - 1} onClick={() => onPage(Math.min(pages - 1, page + 1))} style={hazardPageBtnStyle(page >= pages - 1)}>下一页</button>
            <button disabled={page >= pages - 1} onClick={() => onPage(pages - 1)} style={hazardPageBtnStyle(page >= pages - 1)}>末页</button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function StationChiefV2Dashboard() {
  const [searchParams, setSearchParams] = useSearchParams()

  // 数据库数据状态
  const [workGroups, setWorkGroups] = useState<WorkGroup[]>([])
  const [experts, setExperts] = useState<Expert[]>([])
  const [enterprises, setEnterprises] = useState<Enterprise[]>([])
  const [hazardRecords, setHazardRecords] = useState<Hazard[]>([])
  const [enterpriseCount, setEnterpriseCount] = useState(0)
  const [loading, setLoading] = useState(true)

  // 全局筛选状态（工作组、专家、企业、行业）
  const [filterTeam, setFilterTeam] = useState<string>('all')
  const [filterExpert, setFilterExpert] = useState<string>('all')
  const [filterEnterprise, setFilterEnterprise] = useState<string>('all')
  const [filterIndustry, setFilterIndustry] = useState<string>('all')

  // 日常监管页专属筛选状态
  const [dailyVillage, setDailyVillage] = useState<string>('all')
  const [dailyStatus, setDailyStatus] = useState<string>('all')

  // 责任主体总数指标卡：新增户数对比周期（/昨日 /上周 /上月）
  const [subjectGrowthPeriod, setSubjectGrowthPeriod] = useState<'yesterday' | 'week' | 'month'>('yesterday')
  const subjectGrowthValue = subjectGrowthPeriod === 'yesterday' ? 12 : subjectGrowthPeriod === 'week' ? 68 : 245
  // 村社选项（取自工作组所属区域）
  const villages = useMemo(
    () => Array.from(new Set(workGroups.map(w => w.area))).filter(Boolean).sort(),
    [workGroups],
  )

  // 加载数据
  useEffect(() => {
    async function loadData() {
      try {
        await initDatabase()
        const [groups, expertList, enterpriseList, hazards, stats] = await Promise.all([
          getWorkGroups(),
          getExperts(),
          getEnterprises(),
          getHazards(),
          getEnterpriseStats()
        ])
        setWorkGroups(groups)
        setExperts(expertList)
        setEnterprises(enterpriseList)
        setHazardRecords(hazards)
        setEnterpriseCount(stats.total)
      } catch (err) {
        console.error('Failed to load data:', err)
      } finally {
        setLoading(false)
      }
    }
    loadData()
  }, [])

  // 从 URL 读取 tab 参数，默认 'industry'（组织与人员/任务计划已升级为顶级页签）
  const urlDimension = searchParams.get('tab')
  const dimension: Dimension = VALID_DIMENSIONS.includes(urlDimension as Dimension) ? urlDimension as Dimension : 'industry'

  // 顶级页面：station（平台底数总览）、duty（人员履职统计）、special（检查任务统计）等
  const pageParam = searchParams.get('page')
  const topPage: TopLevelPage = pageParam === 'chaxuan-yiti' ? 'chaxuan-yiti' : pageParam === 'ai-glasses' ? 'ai-glasses' : pageParam === 'duty' ? 'duty' : pageParam === 'special' ? 'duty' : pageParam === 'state' ? 'state' : pageParam === 'yuzhi-sync' ? 'yuzhi-sync' : pageParam === 'yuzhi' ? 'yuzhi' : 'station'

  // 日期筛选状态
  const [timeRange, setTimeRange] = useState<TimeRange>('month')
  const [specificMonth, setSpecificMonth] = useState('')

  // 根据 timeRange 或 specificMonth 计算实际起止日期
  const dateRange = useMemo((): { start: string; end: string } => {
    if (specificMonth) {
      const d = new Date(Number(specificMonth.split('-')[0]), Number(specificMonth.split('-')[1]), 0)
      return { start: `${specificMonth}-01`, end: fmtDate(d) }
    }
    switch (timeRange) {
      case 'month':       return { start: fmtDate(monthStart),      end: fmtDate(monthEnd) }
      case 'quarter':     return { start: fmtDate(quarterStart),    end: fmtDate(quarterEnd) }
      case 'year':        return { start: fmtDate(yearStart),       end: fmtDate(yearEnd) }
      case 'prevMonth':   return { start: fmtDate(prevMonthStart),  end: fmtDate(prevMonthEnd) }
      case 'prevQuarter': return { start: fmtDate(prevQuarterStart), end: fmtDate(prevQuarterEnd) }
    }
  }, [timeRange, specificMonth])

  // 全局 KPI 筛选状态
  const [selectedKpi, setSelectedKpi] = useState<string | null>(null)
  // 检查次数明细弹窗
  const [showCheckDetail, setShowCheckDetail] = useState(false)
  const [checkDetailPage, setCheckDetailPage] = useState(0)
  const [checkDetailSortKey, setCheckDetailSortKey] = useState<keyof CheckDetail | null>(null)
  const [checkDetailSortDir, setCheckDetailSortDir] = useState<'asc' | 'desc'>('asc')
  const checkDetails = useMemo(() => {
    const names = enterprises.length ? enterprises.map(e => e.name) : CHECK_FALLBACK_ENT_NAMES
    const insp = experts.length ? experts.map(e => e.name) : CHECK_FALLBACK_INSPECTORS
    return generateCheckDetails(names, insp, 50)
  }, [enterprises, experts])
  // 排序后的全量数据（先排序再分页）
  const checkDetailSorted = useMemo(() => {
    if (!checkDetailSortKey) return checkDetails
    const key = checkDetailSortKey
    const dir = checkDetailSortDir === 'asc' ? 1 : -1
    return [...checkDetails].sort((a, b) => {
      const va = a[key], vb = b[key]
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir
      return String(va).localeCompare(String(vb), 'zh-Hans-CN') * dir
    })
  }, [checkDetails, checkDetailSortKey, checkDetailSortDir])
  const CHECK_PAGE_SIZE = 10
  const checkDetailPages = Math.max(1, Math.ceil(checkDetailSorted.length / CHECK_PAGE_SIZE))
  const checkDetailPaged = checkDetailSorted.slice(checkDetailPage * CHECK_PAGE_SIZE, checkDetailPage * CHECK_PAGE_SIZE + CHECK_PAGE_SIZE)
  // 点击排序表头：同列切换升/降序，新列默认升序
  const toggleSort = (key: keyof CheckDetail) => {
    if (checkDetailSortKey === key) {
      setCheckDetailSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setCheckDetailSortKey(key)
      setCheckDetailSortDir('asc')
    }
    setCheckDetailPage(0)
  }
  // 导出检查明细为 CSV（含 BOM 防中文乱码）
  const exportCheckDetails = () => {
    const headers = ['序号', '检查类型', '企业名称', '社会信用代码', '检查人/执行人', '检查时间', '是否办结']
    const rows = checkDetails.map(d => [d.seq, d.type, d.name, d.creditCode, d.inspector, d.time, d.closed])
    const csv = '﻿' + [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `检查次数明细_${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  // 隐患总数明细弹窗
  const [showHazardDetail, setShowHazardDetail] = useState(false)
  const [hazardDetailPage, setHazardDetailPage] = useState(0)
  const [hazardDetailSortKey, setHazardDetailSortKey] = useState<keyof HazardDetail | null>(null)
  const [hazardDetailSortDir, setHazardDetailSortDir] = useState<'asc' | 'desc'>('asc')
  const hazardDetails = useMemo(() => {
    const names = enterprises.length ? enterprises.map(e => e.name) : CHECK_FALLBACK_ENT_NAMES
    return generateHazardDetails(names, 50, false)
  }, [enterprises])
  const hazardDetailSorted = useMemo(() => {
    if (!hazardDetailSortKey) return hazardDetails
    const key = hazardDetailSortKey
    const dir = hazardDetailSortDir === 'asc' ? 1 : -1
    return [...hazardDetails].sort((a, b) => {
      const va = a[key], vb = b[key]
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir
      return String(va).localeCompare(String(vb), 'zh-Hans-CN') * dir
    })
  }, [hazardDetails, hazardDetailSortKey, hazardDetailSortDir])
  const hazardDetailPages = Math.max(1, Math.ceil(hazardDetailSorted.length / HAZARD_PAGE_SIZE))
  const hazardDetailPaged = hazardDetailSorted.slice(hazardDetailPage * HAZARD_PAGE_SIZE, hazardDetailPage * HAZARD_PAGE_SIZE + HAZARD_PAGE_SIZE)
  const toggleHazardSort = (key: keyof HazardDetail) => {
    if (hazardDetailSortKey === key) setHazardDetailSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    else { setHazardDetailSortKey(key); setHazardDetailSortDir('asc') }
    setHazardDetailPage(0)
  }
  const exportHazardDetails = () => {
    const headers = ['序号', '企业名称', '社会信用代码', '隐患描述', '隐患等级', '状态', '发现时间', '整改期限', '逾期天数']
    const rows = hazardDetails.map(d => [d.seq, d.name, d.creditCode, d.description, d.level, d.status, d.discoveredAt, d.deadline, d.overdueDays])
    const csv = '﻿' + [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `隐患总数明细_${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  // 重大隐患总数明细弹窗
  const [showSeriousDetail, setShowSeriousDetail] = useState(false)
  const [seriousDetailPage, setSeriousDetailPage] = useState(0)
  const [seriousDetailSortKey, setSeriousDetailSortKey] = useState<keyof HazardDetail | null>(null)
  const [seriousDetailSortDir, setSeriousDetailSortDir] = useState<'asc' | 'desc'>('asc')
  const seriousDetails = useMemo(() => {
    const names = enterprises.length ? enterprises.map(e => e.name) : CHECK_FALLBACK_ENT_NAMES
    return generateHazardDetails(names, 50, true)
  }, [enterprises])
  const seriousDetailSorted = useMemo(() => {
    if (!seriousDetailSortKey) return seriousDetails
    const key = seriousDetailSortKey
    const dir = seriousDetailSortDir === 'asc' ? 1 : -1
    return [...seriousDetails].sort((a, b) => {
      const va = a[key], vb = b[key]
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir
      return String(va).localeCompare(String(vb), 'zh-Hans-CN') * dir
    })
  }, [seriousDetails, seriousDetailSortKey, seriousDetailSortDir])
  const seriousDetailPages = Math.max(1, Math.ceil(seriousDetailSorted.length / HAZARD_PAGE_SIZE))
  const seriousDetailPaged = seriousDetailSorted.slice(seriousDetailPage * HAZARD_PAGE_SIZE, seriousDetailPage * HAZARD_PAGE_SIZE + HAZARD_PAGE_SIZE)
  const toggleSeriousSort = (key: keyof HazardDetail) => {
    if (seriousDetailSortKey === key) setSeriousDetailSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    else { setSeriousDetailSortKey(key); setSeriousDetailSortDir('asc') }
    setSeriousDetailPage(0)
  }
  const exportSeriousDetails = () => {
    const headers = ['序号', '企业名称', '社会信用代码', '隐患描述', '隐患等级', '状态', '发现时间', '整改期限', '逾期天数']
    const rows = seriousDetails.map(d => [d.seq, d.name, d.creditCode, d.description, d.level, d.status, d.discoveredAt, d.deadline, d.overdueDays])
    const csv = '﻿' + [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `重大隐患总数明细_${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  // 风险等级筛选状态（多选，空数组表示全部）
  const RISK_LEVEL_OPTIONS: { value: RiskLevelValue; label: string }[] = [
    { value: 'major', label: '重大风险' },
    { value: 'high', label: '较大风险' },
    { value: 'medium', label: '一般风险' },
    { value: 'low', label: '低风险' },
  ]
  const [riskLevels, setRiskLevels] = useState<RiskLevelValue[]>([])

  // 责任主体类型筛选
  const [filterEntityType, setFilterEntityType] = useState<'all' | 'production' | 'venue'>('all')

  // 企业状态多选筛选
  const ENTERPRISE_STATUSES = ['正常', '托管', '歇业中', '未核实', '停业', '搬迁', '虚拟注册', '注销']
  const [filterStatuses, setFilterStatuses] = useState<string[]>(['正常', '托管', '歇业中', '未核实'])
  const [showStatusDropdown, setShowStatusDropdown] = useState(false)
  const [filterFireType, setFilterFireType] = useState<'all' | 'fireKey' | 'nineSmall' | 'general'>('all')
  const [showChangelog, setShowChangelog] = useState(false)

  // 看板顶部「日常监管图表」复用组件所需的稳定 props（避免每次渲染重复生成 1160 条 mock 数据）
  const dailyChartOptions = useMemo(() => ({
    villages,
    workGroups: workGroups.map(w => w.name),
    experts: experts.map(e => e.name),
  }), [villages, workGroups, experts])
  const dailyChartFilters = useMemo(() => ({
    village: dailyVillage,
    risk: riskLevels,
    entityType: filterEntityType,
    fireType: filterFireType,
    expert: filterExpert,
    team: filterTeam,
    status: dailyStatus,
  }), [dailyVillage, riskLevels, filterEntityType, filterFireType, filterExpert, filterTeam, dailyStatus])

  // 全局筛选选项：新增四项分类
  const PROD_SAFETY_OPTIONS = ['工贸企业', '高危行业企业', '其他生产经营单位', '非生产经营单位']
  const FIRE_SAFETY_OPTIONS = ['消防重点单位', '一般单位（不含九小）', '九小场所', '其他场所（含出租房等）']
  const UNIT_CATEGORY_OPTIONS = ['生产加工企业', '园区', '园区+生产加工企业', '办公（贸易）类企业', '仓储经营或物流经营', '加油站', '其他']
  // 所属部门选项（取自工作组数据，与检查及隐患数据页的部门概念一致）
  const DEPARTMENT_OPTIONS = workGroups.length > 0
    ? workGroups.map(w => w.name)
    : ['综合协调组', '监督检查组', '宣传培训组', '应急救援组']
  const PLACE_CATEGORY_OPTIONS = ['综合体', '园区', '承租企业', '承租商户', '一般企业', '场所']
  const [filterPlaceCategory, setFilterPlaceCategory] = useState<string>('all')

  // 新增：生效态（查询后写入）
  const [filterProdSafety, setFilterProdSafety] = useState<string>('all')
  const [filterFireSafety, setFilterFireSafety] = useState<string>('all')
  const [filterUnitCategory, setFilterUnitCategory] = useState<string>('all')
  const [filterDepartment, setFilterDepartment] = useState<string>('all')

  // ─── 全局筛选「查询 / 重置」：草稿态 ─────────────────────────────
  // 下拉控件只改草稿，点「查询」后一次性写入生效态；「重置」同时清空草稿与生效态
  const DEFAULT_STATUS_FILTER = ['正常', '托管', '歇业中', '未核实']
  const [dTimeRange, setDTimeRange] = useState<TimeRange>('month')
  const [dSpecificMonth, setDSpecificMonth] = useState('')
  const [dRiskLevels, setDRiskLevels] = useState<RiskLevelValue[]>([])
  const [showRiskDropdown, setShowRiskDropdown] = useState(false)
  const [dStatuses, setDStatuses] = useState<string[]>(DEFAULT_STATUS_FILTER)
  const [dExpert, setDExpert] = useState<string>('all')
  const [dPlaceCategory, setDPlaceCategory] = useState<string>('all')
  // 新增筛选项草稿态
  const [dProdSafety, setDProdSafety] = useState<string>('all')
  const [dFireSafety, setDFireSafety] = useState<string>('all')
  const [dUnitCategory, setDUnitCategory] = useState<string>('all')
  const [dDepartment, setDDepartment] = useState<string>('all')

  const handleGlobalQuery = () => {
    setTimeRange(dTimeRange)
    setSpecificMonth(dSpecificMonth)
    setRiskLevels([...dRiskLevels])
    setFilterStatuses([...dStatuses])
    setFilterExpert(dExpert)
    setFilterPlaceCategory(dPlaceCategory)
    // 所属部门复用工作组筛选，联动趋势图与日常监管图表
    setFilterTeam(dDepartment)
    setFilterProdSafety(dProdSafety)
    setFilterFireSafety(dFireSafety)
    setFilterUnitCategory(dUnitCategory)
    setFilterDepartment(dDepartment)
  }
  const handleGlobalReset = () => {
    setTimeRange('month')
    setSpecificMonth('')
    setRiskLevels([])
    setFilterStatuses([...DEFAULT_STATUS_FILTER])
    setFilterExpert('all')
    setFilterPlaceCategory('all')
    setFilterTeam('all')
    setFilterProdSafety('all')
    setFilterFireSafety('all')
    setFilterUnitCategory('all')
    setFilterDepartment('all')
    setDTimeRange('month')
    setDSpecificMonth('')
    setDRiskLevels([])
    setDStatuses([...DEFAULT_STATUS_FILTER])
    setDExpert('all')
    setDPlaceCategory('all')
    setDProdSafety('all')
    setDFireSafety('all')
    setDUnitCategory('all')
    setDDepartment('all')
  }

  // 人员履职统计 - 子 tab：人员履职统计 / 检查任务统计
  const [dutySubTab, setDutySubTab] = useState<'duty' | 'special'>('duty')
  const changeLogDefault = useMemo(() => [
    {
      id: 48,
      date: '2026-12-08',
      location: '履职与任务分析 / 检查任务统计',
      content: '任务统计表选项卡仅保留「周期性检查」，删除「全部」「专项检查」两个选项卡，默认展示周期性检查数据',
      editing: false,
    },
    {
      id: 47,
      date: '2026-12-08',
      location: '履职与任务分析 / 检查任务统计',
      content: '统计指标卡上方新增一行备注：仅展示权限范围内数据',
      editing: false,
    },
    {
      id: 46,
      date: '2026-12-08',
      location: '监管对象分析',
      content: '删除「园区主体分析」子 tab，移除子 tab 切换栏，直接展示企业风险画像内容；「责任主体列表」更名为「企业列表」',
      editing: false,
    },
    {
      id: 45,
      date: '2026-12-08',
      location: '监管对象分析',
      content: '全局筛选条件新增「专家」下拉，与自查自纠趋势图联动',
      editing: false,
    },
    {
      id: 44,
      date: '2026-12-08',
      location: '全局筛选栏（综合态势总览 / 履职与任务分析 / 监管对象分析）',
      content: '1. 删除「责任主体类型」「消防类型」「工作组」筛选项\n2. 新增「生产经营安全分类」「消防安全分类」「单位类别」「所属部门」四个筛选项；其中「所属部门」复用工作组数据，联动趋势图与日常监管图表',
      editing: false,
    },
    {
      id: 43,
      date: '2026-12-08',
      location: '顶级页签',
      content: '顶级页签「履职与任务管理」更名为「履职与任务分析」，「三方同步任务」更名为「三方同步任务分析」（含页面标题）',
      editing: false,
    },
    {
      id: 42,
      date: '2026-12-08',
      location: '顶级页签 / 子 tab',
      content: '按平台定位统一命名体系：顶级页签「平台底数总览/人员履职统计/责任主体分析/检查及隐患数据/村社数据看板/三方同步任务看板」分别更名为「综合态势总览/履职与任务管理/监管对象分析/检查与隐患分析/村社网格态势/三方同步任务」；子 tab「工作履职统计/企业看板/园区看板」更名为「人员履职统计/企业风险画像/园区主体分析」',
      editing: false,
    },
    {
      id: 41,
      date: '2026-12-07',
      location: '人员履职统计',
      content: '子 tab1 更名为「工作履职统计」，全局筛选条件移入该子 tab 内（检查任务统计子 tab 不展示筛选）',
      editing: false,
    },
    {
      id: 40,
      date: '2026-12-07',
      location: '人员履职统计',
      content: '页面内容改为横向子 tab：tab1 人员履职统计（待办推送趋势 + 履职内容）、tab2 检查任务统计；原分隔线小节移除',
      editing: false,
    },
    {
      id: 39,
      date: '2026-12-07',
      location: '顶级页签 / 查宣一体',
      content: '「查宣一体」页签及页面标题更名为「查宣一体专项」',
      editing: false,
    },
    {
      id: 38,
      date: '2026-12-07',
      location: '全局筛选栏',
      content: '「风险」筛选项由单选下拉改为多选下拉（支持全选/清空），筛选逻辑同步为多等级并集',
      editing: false,
    },
    {
      id: 37,
      date: '2026-12-07',
      location: '责任主体分析 / 平台底数总览',
      content: '1. 责任主体分析全局筛选去除「工作组」「专家」两项筛选\n2. 平台底数总览删除「风险等级分类统计」表格',
      editing: false,
    },
    {
      id: 36,
      date: '2026-12-07',
      location: '检查及隐患数据',
      content: '「隐患明细列表」与「责任主体维度隐患统计」分页统一为 10 行/页，责任主体统计表改为全量数据分页展示',
      editing: false,
    },
    {
      id: 34,
      date: '2026-12-07',
      location: '顶级页签 / 人员履职统计',
      content: '「检查任务统计」合并至「人员履职统计」页面下方展示，移除独立顶级页签；原 page=special 链接自动指向人员履职统计',
      editing: false,
    },
    {
      id: 33,
      date: '2026-12-07',
      location: '平台底数总览 / 检查及隐患数据',
      content: '「标签隐患分析统计表（非实时数据，隔日更新）」从平台底数总览迁至「检查及隐患数据」页面最下方，标签编辑/筛选功能保留',
      editing: false,
    },
    {
      id: 32,
      date: '2026-12-07',
      location: '平台底数总览 / 总指标',
      content: '检查次数指标组仅保留「检查次数」，删除「远程监管次数」「监督检查次数」及计算公式说明；保留「查看明细」入口',
      editing: false,
    },
    {
      id: 31,
      date: '2026-12-07',
      location: '人员履职统计 / 责任主体分析 / 检查任务统计',
      content: '1. 「人员履职统计」「责任主体分析」复用「平台底数总览」的全局筛选栏\n2. 「检查任务统计」补充当前月 demo 任务数据；任务页签由「日常检查/专项检查/督查督办/抽检」调整为「周期性检查/专项检查」',
      editing: false,
    },
    {
      id: 30,
      date: '2026-12-07',
      location: '顶级页签 / 布局',
      content: '左侧导航中「检查及隐患数据」调整至「村社数据看板」上方',
      editing: false,
    },
    {
      id: 29,
      date: '2026-12-07',
      location: '人员履职统计',
      content: '顶部图表标题由「近一年日常监管数据统计」更名为「近一年待办推送数据统计」',
      editing: false,
    },
    {
      id: 28,
      date: '2026-12-07',
      location: '顶级页签 / 布局',
      content: '1. 删除「日常监管」顶级页签\n2. 顶级页签由横向置顶布局改为左侧竖向导航布局（选中态左侧蓝色竖条、浅蓝底），内容区右侧自适应',
      editing: false,
    },
    {
      id: 27,
      date: '2026-12-07',
      location: '平台底数总览 / 顶级页签',
      content: '1. 「趋势分析」中的「近一年日常监管数据统计」放至「人员履职统计」页最上方，「近一年单位每月自查自纠统计」放至「责任主体分析」页最上方\n2. 「责任主体分析」从维度 tab 单拎出来，升级为顶级页签，与平台底数总览平级\n3. 删除「趋势分析」「隐患详情」两个维度 tab\n4. 「行业分析」tab 标题去除，表格保留在平台底数总览下方\n5. 隐患详情/责任主体分析跳转目标同步更新至对应顶级页签',
      editing: false,
    },
    {
      id: 26,
      date: '2026-12-07',
      location: '平台底数总览 / 顶级页签',
      content: '1. 「应急消防管理站看板」顶级页签更名为「平台底数总览」\n2. 责任主体总数指标卡更名为「责任主体总数（不含：市场内低风险责任主体）」，卡内新增「比昨日/上周/上月新增XX户」（周期以下拉切换）\n3. 「组织与人员」维度 tab 升级为顶级页签「人员履职统计」，「任务计划」维度 tab 升级为顶级页签「检查任务统计」，与平台底数总览平级',
      editing: false,
    },
    {
      id: 25,
      date: '2026-12-07',
      location: '应急消防管理站看板',
      content: '将「日常监管」tab 下的图表（概览 / 五维分析 / 占比分析）放至看板总指标卡下方、维度页签上方，跟随看板全局筛选联动；原日常监管 tab 保留',
      editing: false,
    },
    {
      id: 24,
      date: '2026-12-07',
      location: '组织与人员 / 行业分析',
      content: '1. 组织与人员：删除「（三）检查人员绩效明细」模块\n2. 行业分析：删除「责任主体类型统计表」「消防场所风险等级分类统计表」；「工业企业风险等级分类统计表」更名为「风险等级分类统计」，删除「整改指令书」「复查整改数」两列，新增「高频问题 Top3」列',
      editing: false,
    },
    {
      id: 23,
      date: '2026-12-07',
      location: '检查及隐患数据',
      content: '页面标题右侧新增「修改记录」按钮与弹窗：内置今天的全部改动作为初始记录，支持日期/模块/内容自定义编辑及在线新增，独立持久化到 localStorage',
      editing: false,
    },
    {
      id: 22,
      date: '2026-12-07',
      location: '检查及隐患数据',
      content: '1. 检查人员统计表新增分页，每页 10 行，合计行固定在表格底部\n2. 隐患详情去除「隐患详情」标题；筛选项并入「隐患明细列表」内；删除「来源」筛选项；表格及导出的「来源」列改为「检查方式」',
      editing: false,
    },
    {
      id: 21,
      date: '2026-12-07',
      location: '检查及隐患数据',
      content: '1. 页签及页面标题「检查数据统计」更名为「检查及隐患数据」\n2. 「按检查方式统计」更名为「各检查方式产生的隐患统计表」，「按人员统计」更名为「检查人员统计表」\n3. 检查人员统计表：检查人员列与所属部门列互换位置（检查人员在前），导出同步',
      editing: false,
    },
    {
      id: 20,
      date: '2026-12-07',
      location: '检查数据统计',
      content: '将「趋势分析」tab 的「近一年隐患数量趋势」图迁移至「检查数据统计」，放在筛选条件下方、「按检查方式统计」上方，并联动全局「隐患等级」筛选',
      editing: false,
    },
    {
      id: 19,
      date: '2026-12-07',
      location: '检查数据统计',
      content: '1. 将「隐患详情」tab 的隐患明细列表与责任主体维度隐患统计表迁移至「检查数据统计」，放在「按人员统计」表下方\n2. 全局筛选栏新增「隐患等级」下拉（全部/重大事故隐患/一般事故隐患），驱动下方隐患详情表格',
      editing: false,
    },
    {
      id: 18,
      date: '2026-11-26',
      location: '组织与人员',
      content: '（二）检查人员工作量统计：删除隐患来源中的「记隐患」列',
      editing: false,
    },
    {
      id: 17,
      date: '2026-11-25',
      location: '组织与人员',
      content: '（二）检查人员工作量统计：隐患来源新增「随手拍」「记隐患」两列',
      editing: false,
    },
    {
      id: 16,
      date: '2026-11-13',
      location: '组织与人员',
      content: '删除「全部任务 - 汇总进度」模块（按工作组 / 按专家 两组进度条）',
      editing: false,
    },
    {
      id: 15,
      date: '2026-11-13',
      location: '组织与人员',
      content: '1. 删除「（二）人员履职情况表」整个模块\n2. 「（四）专家7维度绩效得分明细」更名为「检查人员绩效明细」\n3. 剩余模块重新编号：（一）工作组考核指标、（二）检查人员工作量统计、（三）检查人员绩效明细',
      editing: false,
    },
    {
      id: 14,
      date: '2026-11-13',
      location: '组织与人员 / 检查人员工作量统计',
      content: '1. 列名调整：「姓名」→「人员姓名」，「配合工作组」→「所属部门」（搜索框提示同步）\n2. 原「发现隐患、重大隐患、已整改」3 列改为 4 列：「重大隐患数、已整改重大隐患、发现隐患数、已整改隐患」；导出同步，新增已整改重大隐患字段',
      editing: false,
    },
    {
      id: 13,
      date: '2026-11-13',
      location: '组织与人员 / 检查人员工作量统计',
      content: '1. 原「（三）专家履职情况表」更名为「（三）检查人员工作量统计」\n2. 删除列：AI评估总分、整改率、整改中、逾期、风险标注、视频待办、隐患待办、信息完善、IM咨询、服务日志，并整组删除「日常监管隐患推送数据」（检查单推送户数/次数/办结数量/办结率 4 列）\n3. 「负责」改「负责企业数」、「检查」改「检查次数」，并在其右侧新增「检查户数」「检查闭环数」两列；导出同步',
      editing: false,
    },
    {
      id: 12,
      date: '2026-11-06',
      location: '检查数据统计',
      content: '按检查方式统计、按人员统计两个列表：原「已推送隐患、重大隐患」两列调整为「重大隐患、重大隐患已整改、已推送隐患」三列（位于发现隐患右侧），导出同步',
      editing: false,
    },
    {
      id: 11,
      date: '2026-11-05',
      location: '责任主体分析 / 全局筛选栏',
      content: '1. 企业看板在「责任主体名称」右侧新增「房东名称」列（承租企业/承租商户显示房东，其余显示 /），搜索框同时支持房东名称，导出同步新增该列\n2. 全局筛选新增「企业场所分类」（综合体/园区/承租企业/承租商户/一般企业/场所），联动企业看板与园区看板\n3. 全局筛选最右侧新增「查询」按钮（位于「重置」左侧），筛选改为草稿态：下拉只改草稿，点「查询」才生效，「重置」一键恢复默认',
      editing: false,
    },
    {
      id: 10,
      date: '2026-11-05',
      location: '检查数据统计',
      content: '原「AI眼镜检查看板」页签及页面标题统一更名为「检查数据统计」；筛选栏「清除」按钮移到所有筛选条件最右侧并改为「查询」「重置」两个按钮（草稿/已生效分离，点查询才生效）',
      editing: false,
    },
    {
      id: 9,
      date: '2026-07-17',
      location: '修改记录',
      content: '修改记录弹窗新增"在线新增"功能：点击"+ 新增"按钮可在顶部创建新记录（可编辑日期/模块/内容），保存后自动持久化到 localStorage',
      editing: false,
    },
    {
      id: 8,
      date: '2026-07-17',
      location: '全局筛选栏',
      content: '1. 时间筛选取消跨月(from~to输入框)和"自定义"选项，改为单月快捷下拉\n2. 企业状态筛选标签改为"状态"，默认显示"全部"\n3. "安全责任主体总数"和"覆盖户数"指标卡改用与其他指标卡统一的bordered卡片样式',
      editing: false,
    },
    {
      id: 7,
      date: '2026-07-17',
      location: '责任主体分析',
      content: '删除"监管隐患数/已整改"指标卡，移除对应统计变量',
      editing: false,
    },
    {
      id: 6,
      date: '2026-07-17',
      location: '日常监管',
      content: '日常监管页新增全局筛选条件：村社、风险等级、责任主体类型、消防类型、专家、工作组、状态；概览/五维分析/占比分析三模块改为按筛选条件动态计算',
      editing: false,
    },
    {
      id: 5,
      date: '2026-07-17',
      location: '维度页签',
      content: '将"日常监管"从维度页签升级为与"应急消防管理站看板"平级的顶级页签（位于其右侧），原维度页签区移除"日常监管"',
      editing: false,
    },
    {
      id: 0,
      date: '2026-07-16',
      location: '任务计划',
      content: '指标卡：隐患总数/已整改合并为双列卡片，重大事故隐患数/已整改合并为双列卡片，5个卡片统一风格样式\n表格：隐患总数/已整改合并同列显示，重大事故隐患数/已整改合并同列显示\n修改记录合并到看板主修改记录',
      editing: false,
    },
    {
      id: -1,
      date: '2026-07-16',
      location: '组织与人员',
      content: '（二）人员履职情况表，"所在工作组"字段增加排序功能',
      editing: false,
    },
    {
      id: 1,
      date: '2026-07-09',
      location: '责任主体分析',
      content: '新增指标卡：安全检查户数、教育培训户数、自查隐患数（已整改/总数）、监管隐患数（已整改/总数）、重大事故隐患数（已整改/总数）',
      editing: false,
    },
    {
      id: 2,
      date: '2026-07-09',
      location: '维度页签',
      content: '新增"日常监管"维度页签（位于"组织与人员"右侧），包含概览、五维分析、占比分析三个模块',
      editing: false,
    },
    {
      id: 3,
      date: '2026-07-09',
      location: '全局指标卡',
      content: '6个总指标卡的单位（家/次/户/张/项/个）从值下方移至值右侧同行显示',
      editing: false,
    },
    {
      id: 4,
      date: '2026-07-09',
      location: '全局筛选栏',
      content: '1. 全局筛选"主体" → "责任主体类型"\n2. 新增企业状态多选筛选，默认选中 正常/托管/歇业中/未核实\n3. 新增消防类型筛选（消防重点单位/九小场所/一般单位）\n4. 时间筛选支持跨月范围（from ~ to），快捷选项改为下拉框\n5. 风险等级、责任主体类型、消防类型改为下拉框，标签外置',
      editing: false,
    },
  ], [])

  const [changeLogItems, setChangeLogItems] = useState(() => {
    try {
      const saved = localStorage.getItem('stationChief_changeLogItems_v2')
      if (saved) {
        const items = JSON.parse(saved)
        // filter out any stale cross-tab entries
        const valid = items.filter((i: any) => !['一起安平台数据分析', '村社数据看板'].includes(i.location))
        if (valid.length > 0) {
          // 合并 localStorage 数据与 changeLogDefault：补充 missing 的默认条目
          const existingIds = new Set(valid.map((i: any) => i.id))
          const missingDefaults = changeLogDefault.filter((d: any) => !existingIds.has(d.id))
          if (missingDefaults.length > 0) {
            const merged = [...missingDefaults, ...valid].sort((a, b) => b.id - a.id)
            localStorage.setItem('stationChief_changeLogItems_v2', JSON.stringify(merged))
            return merged
          }
          return valid
        }
      }
      return changeLogDefault
    } catch {
      return changeLogDefault
    }
  })
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const [editDate, setEditDate] = useState('')
  const [editLocation, setEditLocation] = useState('')

  const handleNewChangeLog = () => {
    const nextId = Math.max(...changeLogItems.map(i => i.id), 0) + 1
    const today = fmtDate(new Date())
    const newEntry = { id: nextId, date: today, location: '', content: '', editing: true }
    const updated = [newEntry, ...changeLogItems]
    setChangeLogItems(updated)
    setEditingId(nextId)
    setEditText('')
    setEditDate(today)
    setEditLocation('')
    localStorage.setItem('stationChief_changeLogItems_v2', JSON.stringify(updated))
  }

  const handleSaveChangeLog = (itemId: number) => {
    setChangeLogItems(prev => {
      const updated = prev.map(i =>
        i.id === itemId
          ? { ...i, date: editDate, location: editLocation, content: editText, editing: false }
          : i
      )
      localStorage.setItem('stationChief_changeLogItems_v2', JSON.stringify(updated))
      return updated
    })
    setEditingId(null)
  }

  const toggleStatus = (s: string) => {
    setDStatuses(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s])
  }

  const kpiTotals = useMemo(() => {
    const { start, end } = dateRange
    const inRange = hazardRecords.filter(h => {
      const discoveredAt = h.discovered_at || h.created_at
      return discoveredAt >= start && discoveredAt <= end
    })
    const seriousAll = inRange.filter(h => h.level === '重大隐患')
    const closedCount = inRange.filter(h => ['verified', 'closed', 'rectified'].includes(h.status)).length
    const inProgressCount = inRange.filter(h => h.status === 'rectifying').length
    const seriousClosed = seriousAll.filter(h => ['verified', 'closed', 'rectified'].includes(h.status)).length
    const seriousInProgress = seriousAll.filter(h => h.status === 'rectifying').length

    // 月环比：上月同期
    const pmStart = fmtDate(new Date(TODAY.getFullYear(), TODAY.getMonth() - 1, 1))
    const pmEnd = fmtDate(new Date(TODAY.getFullYear(), TODAY.getMonth(), 0))
    const prevMonth = hazardRecords.filter(h => {
      const discoveredAt = h.discovered_at || h.created_at
      return discoveredAt >= pmStart && discoveredAt <= pmEnd
    })
    const currentHazard = closedCount + inProgressCount
    const currentSerious = seriousClosed + seriousInProgress

    const prevMonthHazard = prevMonth.length
    const prevMonthSerious = prevMonth.filter(h => h.level === '重大隐患').length
    const prevMonthClosed = prevMonth.filter(h => ['verified', 'closed', 'rectified'].includes(h.status)).length
    const prevMonthSeriousClosed = prevMonth.filter(h => h.level === '重大隐患' && ['verified', 'closed', 'rectified'].includes(h.status)).length

    const calcChange = (current: number, base: number): number | null =>
      base > 0 ? ((current - base) / base * 100) : null

    // 检查单统计（从专家平台行为数据汇总）
    const allBehavior = experts.map(e => e.expert_platform_behavior).filter(Boolean)
    const todoPushEnterpriseCount = allBehavior.reduce((s, b) => s + (b.todo_push_enterprise_count || 0), 0)
    const todoPushCount = allBehavior.reduce((s, b) => s + (b.todo_push_count || 0), 0)
    const todoClosedCount = allBehavior.reduce((s, b) => s + (b.todo_closed_count || 0), 0)
    const todoClosureRate = allBehavior.length > 0
      ? Math.round(allBehavior.reduce((s, b) => s + (b.todo_closure_rate || 0), 0) / allBehavior.length)
      : 0

    return {
      enterprise: enterpriseCount || workGroups.reduce((s, g) => s + g.enterprise_count, 0),
      hazard: currentHazard,
      serious: currentSerious,
      seriousClosed,
      seriousInProgress,
      closed: closedCount,
      inProgress: inProgressCount,
      deadline: inRange.filter(h => h.status === 'pending' || h.status === 'rectifying').length,
      extended: inRange.filter(h => h.status === 'overdue').length,
      overdue: inRange.filter(h => h.status === 'overdue').length,
      // 检查单统计
      todoPushEnterpriseCount,
      todoPushCount,
      todoClosedCount,
      todoClosureRate,
      // 月环比
      hazardMoM: calcChange(currentHazard, prevMonthHazard),
      seriousMoM: calcChange(currentSerious, prevMonthSerious),
      closedMoM: calcChange(closedCount, prevMonthClosed),
      seriousClosedMoM: calcChange(seriousClosed, prevMonthSeriousClosed),
    }
  }, [dateRange, workGroups, hazardRecords, enterpriseCount, experts])

  const handleDimensionChange = (key: Dimension) => {
    setSearchParams({ tab: key })
  }

  // 跳转到「检查及隐患数据」顶级页签并设置筛选条件（原隐患详情 tab 内容已迁移至此）
  const handleNavigateToHazard = (params: HazardNavigateParams) => {
    const newParams: Record<string, string> = { page: 'ai-glasses' }
    if (params.teamName) newParams.teamName = params.teamName
    if (params.enterpriseName) newParams.enterpriseName = params.enterpriseName
    if (params.enterpriseIds && params.enterpriseIds.length > 0) newParams.enterpriseIds = params.enterpriseIds.join(',')
    if (params.expertName) newParams.expertName = params.expertName
    if (params.riskLevel && params.riskLevel !== 'all') newParams.riskLevel = params.riskLevel
    if (params.status) newParams.status = params.status
    setSearchParams(newParams)
  }

  // 跳转到「责任主体分析」顶级页签并设置筛选条件
  const handleNavigateToState = (params: { teamName?: string; riskLevel?: RiskLevel }) => {
    const newParams: Record<string, string> = { page: 'state' }
    if (params.teamName) newParams.teamName = params.teamName
    if (params.riskLevel && params.riskLevel !== 'all') newParams.riskLevel = params.riskLevel
    setSearchParams(newParams)
  }

  // KPI 卡片渲染组件
  const KpiCard = ({ selectedKpi, setSelectedKpi, item, accentBar, compact, mom, yoy, onCustomClick }: {
    selectedKpi: string | null
    setSelectedKpi: (k: string | null) => void
    item: { key: string; label: string; value: number; unit: string; color: string; tip?: string }
    accentBar?: string
    compact?: boolean
    mom?: number | null
    yoy?: number | null
    onCustomClick?: () => void
  }) => {
    const isActive = selectedKpi === item.key

    const formatChange = (val: number | null | undefined): string => {
      if (val == null) return ''
      const sign = val > 0 ? '+' : ''
      return `${sign}${val.toFixed(1)}%`
    }
    const changeColor = (val: number | null | undefined): string => {
      if (val == null) return '#9CA3AF'
      return val > 0 ? '#DC2626' : val < 0 ? '#059669' : '#9CA3AF'
    }
    const changeArrow = (val: number | null | undefined): string => {
      if (val == null) return ''
      return val > 0 ? '↑' : val < 0 ? '↓' : '→'
    }
    const hasComparison = mom != null || yoy != null

    return (
      <div
        key={item.key}
        onClick={() => onCustomClick ? onCustomClick() : setSelectedKpi(isActive ? null : item.key)}
        style={{
          flex: compact ? 1 : undefined,
          flexShrink: compact ? undefined : 0,
          position: 'relative',
          overflow: 'hidden',
          textAlign: 'center',
          padding: compact ? '6px 6px' : '12px 16px',
          borderRadius: 6,
          border: `1px solid ${isActive ? item.color : 'transparent'}`,
          background: isActive ? '#F9FAFB' : 'transparent',
          cursor: 'pointer',
          userSelect: 'none',
          transition: 'all 0.15s',
          minWidth: compact ? 60 : 100,
        }}
        title={item.tip || item.label}
      >
        {accentBar && (
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: accentBar }} />
        )}
        <div style={{ fontSize: compact ? 10 : 11, color: isActive ? item.color : '#6B7280', marginBottom: compact ? 2 : 4, fontWeight: 500, whiteSpace: 'nowrap' }}>
          {item.label}
          {item.tip && <span style={{ marginLeft: 3, color: '#9CA3AF', fontSize: 10 }}>ⓘ</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <span style={{ fontSize: compact ? 18 : 24, fontWeight: 700, color: item.color, lineHeight: 1.1, whiteSpace: 'nowrap' }}>
            {item.value}
            <span style={{ fontSize: compact ? 10 : 12, fontWeight: 400, color: '#9CA3AF', marginLeft: 3 }}>{item.unit}</span>
          </span>
          {hasComparison && (
            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1, fontSize: compact ? 9 : 10, fontWeight: 500, lineHeight: 1.2 }}>
              {mom != null && (
                <span style={{ color: changeColor(mom), whiteSpace: 'nowrap' }}>
                  {changeArrow(mom)}{formatChange(mom)}
                  <span style={{ fontSize: compact ? 8 : 9, color: '#9CA3AF' }}> 月环比</span>
                </span>
              )}
              {yoy != null && (
                <span style={{ color: changeColor(yoy), whiteSpace: 'nowrap' }}>
                  {changeArrow(yoy)}{formatChange(yoy)}
                  <span style={{ fontSize: compact ? 8 : 9, color: '#9CA3AF' }}> 同比</span>
                </span>
              )}
            </span>
          )}
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div style={{ padding: '24px', maxWidth: 1400, margin: '0 auto' }}>
        <PageHeader title="应急消防管理站看板" />
        <div style={{ textAlign: 'center', padding: '48px', color: '#9CA3AF' }}>
          加载数据中...
        </div>
      </div>
    )
  }

  const renderGlobalFilterBar = (showTeamExpert: boolean) => (
    <>
      {/* 时间范围筛选（置顶，在指标卡片上方） */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        marginBottom: 12,
        flexWrap: 'wrap',
      }}>
        {/* 时间快捷筛选 */}
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: '#9CA3AF' }}>时间:</span>
          <select
            value={dTimeRange}
            onChange={e => setDTimeRange(e.target.value as TimeRange)}
            style={{
              padding: '2px 8px',
              border: '1px solid #D1D5DB',
              borderRadius: 4,
              fontSize: 12,
              color: '#6B7280',
              background: 'white',
              outline: 'none',
            }}
          >
            <option value="month">本月</option>
            <option value="prevMonth">上月</option>
            <option value="quarter">本季</option>
            <option value="prevQuarter">上季</option>
            <option value="year">本年</option>
          </select>
          <input
            type="month"
            value={dSpecificMonth}
            onChange={e => setDSpecificMonth(e.target.value)}
            style={{
              padding: '2px 6px', border: '1px solid #D1D5DB', borderRadius: 4,
              fontSize: 12, color: dSpecificMonth ? '#4F46E5' : '#9CA3AF', background: 'white', outline: 'none',
            }}
          />
          {dSpecificMonth && (
            <button
              onClick={() => setDSpecificMonth('')}
              style={{
                padding: '2px 6px', border: '1px solid #D1D5DB', borderRadius: 4,
                background: 'white', color: '#9CA3AF', fontSize: 11, cursor: 'pointer',
                lineHeight: 1,
              }}
            >
              ✕
            </button>
          )}
        </div>

        <div style={{ width: 1, height: 20, background: '#E5E7EB' }} />

        {/* 风险等级多选筛选 */}
        <div style={{ position: 'relative' }}>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: '#9CA3AF' }}>风险:</span>
            <button
              onClick={() => setShowRiskDropdown(!showRiskDropdown)}
              style={{
                padding: '2px 8px',
                border: '1px solid #D1D5DB',
                borderRadius: 4,
                background: dRiskLevels.length > 0 && dRiskLevels.length < RISK_LEVEL_OPTIONS.length ? '#EEF2FF' : 'white',
                color: dRiskLevels.length > 0 && dRiskLevels.length < RISK_LEVEL_OPTIONS.length ? '#4F46E5' : '#6B7280',
                fontSize: 12,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                minWidth: 80,
              }}
            >
              {dRiskLevels.length === 0 || dRiskLevels.length === RISK_LEVEL_OPTIONS.length ? '全部' : `${dRiskLevels.length}项`}
            </button>
          </div>
          {showRiskDropdown && (
            <>
              <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 99 }} onClick={() => setShowRiskDropdown(false)} />
              <div style={{
                position: 'absolute', top: '100%', left: 0, marginTop: 4, zIndex: 100,
                background: 'white', border: '1px solid #E5E7EB', borderRadius: 6,
                boxShadow: '0 4px 16px rgba(0,0,0,0.1)', padding: '8px 12px', minWidth: 160,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, paddingBottom: 6, borderBottom: '1px solid #F3F4F6' }}>
                  <button
                    onClick={() => setDRiskLevels(RISK_LEVEL_OPTIONS.map(o => o.value))}
                    style={{ padding: '1px 6px', fontSize: 11, border: '1px solid #D1D5DB', borderRadius: 3, background: 'white', color: '#6B7280', cursor: 'pointer' }}
                  >
                    全选
                  </button>
                  <button
                    onClick={() => setDRiskLevels([])}
                    style={{ padding: '1px 6px', fontSize: 11, border: '1px solid #D1D5DB', borderRadius: 3, background: 'white', color: '#6B7280', cursor: 'pointer' }}
                  >
                    清空
                  </button>
                </div>
                {RISK_LEVEL_OPTIONS.map(o => (
                  <label
                    key={o.value}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0', fontSize: 12, color: '#374151', cursor: 'pointer' }}
                    onClick={() => setDRiskLevels(prev => prev.includes(o.value) ? prev.filter(v => v !== o.value) : [...prev, o.value])}
                  >
                    <input type="checkbox" checked={dRiskLevels.includes(o.value)} onChange={() => {}} style={{ width: 14, height: 14, cursor: 'pointer' }} />
                    {o.label}
                  </label>
                ))}
              </div>
            </>
          )}
        </div>

        <div style={{ width: 1, height: 20, background: '#E5E7EB' }} />

        {/* 状态多选筛选 */}
        <div style={{ position: 'relative' }}>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: '#9CA3AF' }}>状态:</span>
            <button
              onClick={() => setShowStatusDropdown(!showStatusDropdown)}
              style={{
                padding: '2px 8px',
                border: '1px solid #D1D5DB',
                borderRadius: 4,
                background: dStatuses.length < ENTERPRISE_STATUSES.length ? '#EEF2FF' : 'white',
                color: dStatuses.length < ENTERPRISE_STATUSES.length ? '#4F46E5' : '#6B7280',
                fontSize: 12,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                minWidth: 80,
              }}
            >
              {dStatuses.length === ENTERPRISE_STATUSES.length ? '全部' : `${dStatuses.length}项`}
            </button>
          </div>
          {showStatusDropdown && (
            <>
              <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 99 }} onClick={() => setShowStatusDropdown(false)} />
              <div style={{
                position: 'absolute', top: '100%', left: 0, marginTop: 4, zIndex: 100,
                background: 'white', border: '1px solid #E5E7EB', borderRadius: 6,
                boxShadow: '0 4px 16px rgba(0,0,0,0.1)', padding: '8px 12px', minWidth: 160,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, paddingBottom: 6, borderBottom: '1px solid #F3F4F6' }}>
                  <button
                    onClick={() => setDStatuses([...ENTERPRISE_STATUSES])}
                    style={{ padding: '1px 6px', fontSize: 11, border: '1px solid #D1D5DB', borderRadius: 3, background: 'white', color: '#6B7280', cursor: 'pointer' }}
                  >
                    全选
                  </button>
                  <button
                    onClick={() => setDStatuses([])}
                    style={{ padding: '1px 6px', fontSize: 11, border: '1px solid #D1D5DB', borderRadius: 3, background: 'white', color: '#6B7280', cursor: 'pointer' }}
                  >
                    清空
                  </button>
                </div>
                {ENTERPRISE_STATUSES.map(s => (
                  <label
                    key={s}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0', fontSize: 12, color: '#374151', cursor: 'pointer' }}
                    onClick={() => toggleStatus(s)}
                  >
                    <input type="checkbox" checked={dStatuses.includes(s)} onChange={() => {}} style={{ width: 14, height: 14, cursor: 'pointer' }} />
                    {s}
                  </label>
                ))}
              </div>
            </>
          )}
        </div>

        <div style={{ width: 1, height: 20, background: '#E5E7EB' }} />

        {/* 企业场所分类筛选 */}
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: '#9CA3AF' }}>企业场所分类:</span>
          <select
            value={dPlaceCategory}
            onChange={e => setDPlaceCategory(e.target.value)}
            style={{
              padding: '2px 8px',
              border: '1px solid #D1D5DB',
              borderRadius: 4,
              fontSize: 12,
              color: dPlaceCategory !== 'all' ? '#4F46E5' : '#6B7280',
              background: 'white',
              outline: 'none',
              minWidth: 100,
            }}
          >
            <option value="all">全部</option>
            {PLACE_CATEGORY_OPTIONS.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div style={{ width: 1, height: 20, background: '#E5E7EB' }} />

        {/* 生产经营安全分类筛选 */}
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: '#9CA3AF' }}>生产经营安全分类:</span>
          <select
            value={dProdSafety}
            onChange={e => setDProdSafety(e.target.value)}
            style={{
              padding: '2px 8px', border: '1px solid #D1D5DB', borderRadius: 4,
              fontSize: 12, color: dProdSafety !== 'all' ? '#4F46E5' : '#6B7280',
              background: 'white', outline: 'none', minWidth: 130,
            }}
          >
            <option value="all">全部</option>
            {PROD_SAFETY_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>

        <div style={{ width: 1, height: 20, background: '#E5E7EB' }} />

        {/* 消防安全分类筛选 */}
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: '#9CA3AF' }}>消防安全分类:</span>
          <select
            value={dFireSafety}
            onChange={e => setDFireSafety(e.target.value)}
            style={{
              padding: '2px 8px', border: '1px solid #D1D5DB', borderRadius: 4,
              fontSize: 12, color: dFireSafety !== 'all' ? '#4F46E5' : '#6B7280',
              background: 'white', outline: 'none', minWidth: 140,
            }}
          >
            <option value="all">全部</option>
            {FIRE_SAFETY_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>

        <div style={{ width: 1, height: 20, background: '#E5E7EB' }} />

        {/* 单位类别筛选 */}
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: '#9CA3AF' }}>单位类别:</span>
          <select
            value={dUnitCategory}
            onChange={e => setDUnitCategory(e.target.value)}
            style={{
              padding: '2px 8px', border: '1px solid #D1D5DB', borderRadius: 4,
              fontSize: 12, color: dUnitCategory !== 'all' ? '#4F46E5' : '#6B7280',
              background: 'white', outline: 'none', minWidth: 150,
            }}
          >
            <option value="all">全部</option>
            {UNIT_CATEGORY_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>

        <div style={{ width: 1, height: 20, background: '#E5E7EB' }} />

        {/* 所属部门筛选 */}
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: '#9CA3AF' }}>所属部门:</span>
          <select
            value={dDepartment}
            onChange={e => setDDepartment(e.target.value)}
            style={{
              padding: '2px 8px', border: '1px solid #D1D5DB', borderRadius: 4,
              fontSize: 12, color: dDepartment !== 'all' ? '#4F46E5' : '#6B7280',
              background: 'white', outline: 'none', minWidth: 110,
            }}
          >
            <option value="all">全部</option>
            {DEPARTMENT_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>

        {showTeamExpert && (
        <>
        <div style={{ width: 1, height: 20, background: '#E5E7EB' }} />

        {/* 专家筛选 */}
        <select
          value={dExpert}
          onChange={e => setDExpert(e.target.value)}
          style={{
            padding: '2px 8px',
            border: '1px solid #D1D5DB',
            borderRadius: 4,
            fontSize: 12,
            color: dExpert !== 'all' ? '#4F46E5' : '#6B7280',
            background: 'white',
            outline: 'none',
            minWidth: 100,
          }}
        >
          <option value="all">全部专家</option>
          {experts.map(exp => (
            <option key={exp.id} value={exp.name}>{exp.name}</option>
          ))}
        </select>
        </>
        )}

        {/* 查询 / 重置（置于所有筛选条件最右侧） */}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            onClick={handleGlobalQuery}
            style={{
              padding: '3px 14px',
              border: '1px solid #2563EB',
              borderRadius: 4,
              background: '#2563EB',
              color: 'white',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            查询
          </button>
          <button
            onClick={handleGlobalReset}
            style={{
              padding: '3px 14px',
              border: '1px solid #D1D5DB',
              borderRadius: 4,
              background: 'white',
              color: '#374151',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            重置
          </button>
        </div>
      </div>
    </>
  )

  return (
    <div style={{ padding: '24px', maxWidth: 1600, margin: '0 auto', display: 'flex', gap: 24, alignItems: 'flex-start' }}>
      {/* 顶级页面切换 - 左侧竖向导航 */}
      <div style={{
        width: 176,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        padding: '8px 0',
        background: 'white',
        border: '1px solid #E5E7EB',
        borderRadius: 8,
        position: 'sticky',
        top: 24,
      }}>
        <button
          onClick={() => setSearchParams({})}
          style={topNavBtnStyle(topPage === 'station')}
        >
          综合态势总览
        </button>
        <button
          onClick={() => setSearchParams({ page: 'duty' })}
          style={topNavBtnStyle(topPage === 'duty')}
        >
          履职与任务分析
        </button>
        <button
          onClick={() => setSearchParams({ page: 'state' })}
          style={topNavBtnStyle(topPage === 'state')}
        >
          监管对象分析
        </button>
        <button
          onClick={() => setSearchParams({ page: 'ai-glasses' })}
          style={topNavBtnStyle(topPage === 'ai-glasses')}
        >
          检查与隐患分析
        </button>
        <button
          onClick={() => setSearchParams({ page: 'yuzhi' })}
          style={topNavBtnStyle(topPage === 'yuzhi')}
        >
          村社网格态势
        </button>
        <button
          onClick={() => setSearchParams({ page: 'yuzhi-sync' })}
          style={topNavBtnStyle(topPage === 'yuzhi-sync')}
        >
          三方同步任务分析
        </button>
        <button
          onClick={() => setSearchParams({ page: 'chaxuan-yiti' })}
          style={topNavBtnStyle(topPage === 'chaxuan-yiti')}
        >
          查宣一体专项
        </button>
      </div>

      {/* 右侧内容区 */}
      <div style={{ flex: 1, minWidth: 0 }}>
      {topPage === 'duty' ? (
        <>
          <PageHeader title="履职与任务分析" />
          {/* 履职与任务分析 - 子 tab 切换 */}
          <div style={{
            display: 'flex',
            gap: 0,
            marginBottom: 16,
            borderBottom: '2px solid #E5E7EB',
            background: 'white',
          }}>
            {[
              { key: 'duty', label: '人员履职统计' },
              { key: 'special', label: '检查任务统计' },
            ].map(sub => {
              const isActive = dutySubTab === sub.key
              return (
                <button
                  key={sub.key}
                  onClick={() => setDutySubTab(sub.key as 'duty' | 'special')}
                  style={{
                    padding: '8px 18px',
                    border: 'none',
                    borderBottom: isActive ? '2px solid #4F46E5' : '2px solid transparent',
                    marginBottom: -2,
                    background: 'transparent',
                    color: isActive ? '#4F46E5' : '#6B7280',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: isActive ? 700 : 500,
                    transition: 'color 0.15s, border-color 0.15s',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {sub.label}
                </button>
              )
            })}
          </div>

          {dutySubTab === 'duty' && (
            <>
              {/* 筛选条件仅在工作履职统计子 tab 内展示 */}
              {renderGlobalFilterBar(true)}
              {/* 近一年待办推送数据统计：从「趋势分析」迁至人员履职统计最上方 */}
              <ExpertTodoTrendChart filterTeam={filterTeam} filterExpert={filterExpert} filterEnterprise={filterEnterprise} filterIndustry={filterIndustry} />
              <DutyDimension dateRange={dateRange} riskLevels={riskLevels} timeRange={timeRange} selectedKpi={selectedKpi} setSelectedKpi={setSelectedKpi} onNavigateToHazard={handleNavigateToHazard} onNavigateToState={handleNavigateToState} filterEntityType={filterEntityType} />
            </>
          )}

          {dutySubTab === 'special' && (
            <>
              {/* 数据权限备注：位于统计指标卡上方 */}
              <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 12 }}>仅展示权限范围内数据</div>
              <SpecialDimension dateRange={dateRange} riskLevels={riskLevels} timeRange={timeRange} selectedKpi={selectedKpi} onNavigateToHazard={handleNavigateToHazard} filterEntityType={filterEntityType} />
            </>
          )}
        </>
      ) : topPage === 'state' ? (
        <>
          <PageHeader title="监管对象分析" />
          {renderGlobalFilterBar(true)}
          {/* 近一年单位每月自查自纠统计：从「趋势分析」迁至责任主体分析最上方 */}
          <SelfCheckTrendChart filterTeam={filterTeam} filterExpert={filterExpert} filterEnterprise={filterEnterprise} filterIndustry={filterIndustry} />
          {/* 园区主体分析 tab 已删除，企业风险画像内容直接展示 */}
          <StateDimension dateRange={dateRange} timeRange={timeRange} filterEntityType={filterEntityType} placeCategory={filterPlaceCategory} navigateParams={{
            teamName: searchParams.get('teamName') || undefined,
            enterpriseName: searchParams.get('enterpriseName') || undefined,
          }} />
        </>
      ) : topPage === 'yuzhi' ? (
        <YuzhiSyncDimension />
      ) : topPage === 'yuzhi-sync' ? (
        <YuzhiSyncDashboard />
      ) : topPage === 'ai-glasses' ? (
        <AiGlassesDashboard />
      ) : topPage === 'chaxuan-yiti' ? (
        <ChaxuanYitiDashboard />
      ) : (
        <>
      <PageHeader
        title="综合态势总览"
        actions={
          <button
            onClick={() => setShowChangelog(true)}
            style={{
              display: 'flex', alignItems: 'center', gap: 4,
              padding: '4px 10px', borderRadius: 6, border: '1px solid #E5E7EB',
              background: '#F9FAFB', color: '#6B7280',
              fontSize: 12, cursor: 'pointer', fontWeight: 500,
              whiteSpace: 'nowrap',
            }}
          >
            📝 修改记录
          </button>
        }
      />

      {renderGlobalFilterBar(true)}

      {/* KPI 指标卡片 - 第一行：安全责任主体 / 检查次数 / 覆盖户数 / 检查单 */}
      <div style={{
        display: 'flex',
        gap: 12,
        marginBottom: 8,
        alignItems: 'stretch',
      }}>
        {/* 责任主体总数（不含：市场内低风险责任主体） */}
        <div style={{ flex: '0 0 auto', background: 'white', borderRadius: 8, padding: '10px 14px', border: '1px solid #9CA3AF', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ fontSize: 11, color: '#6B7280', marginBottom: 2, whiteSpace: 'nowrap' }}>责任主体总数（不含：市场内低风险责任主体） ⓘ</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: '#1D4ED8', lineHeight: 1.2 }}>{enterprises.length.toLocaleString()} <span style={{ fontSize: 12, fontWeight: 400, color: '#9CA3AF' }}>家</span></div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 3, marginTop: 3, fontSize: 10, color: '#6B7280', whiteSpace: 'nowrap' }}>
            <span>比</span>
            <select
              value={subjectGrowthPeriod}
              onChange={e => setSubjectGrowthPeriod(e.target.value as 'yesterday' | 'week' | 'month')}
              onClick={e => e.stopPropagation()}
              style={{ padding: '0 2px', border: '1px solid #D1D5DB', borderRadius: 3, fontSize: 10, color: '#374151', background: 'white', outline: 'none', cursor: 'pointer' }}
            >
              <option value="yesterday">昨日</option>
              <option value="week">上周</option>
              <option value="month">上月</option>
            </select>
            <span>新增 <span style={{ color: '#DC2626', fontWeight: 600 }}>{subjectGrowthValue}</span> 户</span>
          </div>
        </div>
        {/* 检查次数 */}
        <div style={{
          flex: 1,
          border: '1px solid #FED7AA',
          borderRadius: 8,
          background: '#FFF7ED',
          padding: '8px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          minWidth: 0,
        }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingBottom: 4, borderBottom: '1px dashed #FED7AA' }}>
            <button
              onClick={(e) => { e.stopPropagation(); setCheckDetailPage(0); setShowCheckDetail(true) }}
              style={{
                width: 56,
                padding: '2px 0',
                border: '1px solid #F59E0B',
                borderRadius: 4,
                background: '#FFF',
                color: '#B45309',
                fontSize: 10,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                lineHeight: 1,
              }}
              onMouseEnter={e => { e.currentTarget.style.background = '#FFFBEB'; e.currentTarget.style.borderColor = '#D97706' }}
              onMouseLeave={e => { e.currentTarget.style.background = '#FFF'; e.currentTarget.style.borderColor = '#F59E0B' }}
            >
              查看明细
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flex: 1 }}>
            <KpiCard
              selectedKpi={selectedKpi}
              setSelectedKpi={setSelectedKpi}
              item={{ key: 'checkCount', label: '检查次数', value: 8240, unit: '次', color: '#B45309', tip: '点击查看检查次数明细' }}
              compact
              onCustomClick={() => { setCheckDetailPage(0); setShowCheckDetail(true) }}
            />
          </div>
        </div>
        {/* 覆盖户数 */}
        <div style={{ flex: '0 0 auto', background: 'white', borderRadius: 8, padding: '10px 14px', border: '1px solid #9CA3AF', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ fontSize: 11, color: '#6B7280', marginBottom: 2, whiteSpace: 'nowrap' }}>覆盖户数 ⓘ</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: '#374151', lineHeight: 1.2 }}>{kpiTotals.enterprise.toLocaleString()} <span style={{ fontSize: 12, fontWeight: 400, color: '#9CA3AF' }}>户</span></div>
        </div>

        {/* 检查单统计组 */}
        <div style={{
          flex: 1,
          border: '1px solid #A7F3D0',
          borderRadius: 8,
          background: '#F0FDF4',
          padding: '8px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          minWidth: 0,
        }}>
          <div style={{ fontSize: 11, color: '#065F46', textAlign: 'center', fontWeight: 600, paddingBottom: 4, borderBottom: '1px dashed #A7F3D0', whiteSpace: 'nowrap' }}>
            远程监管隐患推送数据统计
          </div>
          <div style={{ display: 'flex', gap: 8, flex: 1 }}>
            <KpiCard
              selectedKpi={selectedKpi}
              setSelectedKpi={setSelectedKpi}
              item={{ key: 'todoPushEnterprise', label: '检查单推送户数', value: kpiTotals.todoPushEnterpriseCount, unit: '户', color: '#059669' }}
              compact
            />
            <KpiCard
              selectedKpi={selectedKpi}
              setSelectedKpi={setSelectedKpi}
              item={{ key: 'todoPushCount', label: '检查单推送次数', value: kpiTotals.todoPushCount, unit: '次', color: '#047857' }}
              compact
            />
            <KpiCard
              selectedKpi={selectedKpi}
              setSelectedKpi={setSelectedKpi}
              item={{ key: 'todoClosedCount', label: '检查单办结数量', value: kpiTotals.todoClosedCount, unit: '件', color: '#065F46' }}
              compact
            />
            <KpiCard
              selectedKpi={selectedKpi}
              setSelectedKpi={setSelectedKpi}
              item={{ key: 'todoClosureRate', label: '检查单办结率', value: kpiTotals.todoClosureRate, unit: '%', color: '#064E3B' }}
              compact
            />
          </div>
        </div>
      </div>

      {/* KPI 指标卡片 - 第二行：隐患统计 / 重大隐患统计 */}
      <div style={{
        display: 'flex',
        gap: 12,
        marginBottom: 12,
        alignItems: 'stretch',
      }}>
        {/* 隐患统计组 */}
        <div style={{
          flex: 1,
          border: '1px solid #D1D5DB',
          borderRadius: 8,
          background: '#FAFAFA',
          padding: '8px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          minWidth: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 4, borderBottom: '1px dashed #E5E7EB' }}>
            <div style={{ width: 56 }} />
            <div style={{ fontSize: 11, color: '#6B7280', textAlign: 'center', fontWeight: 600, whiteSpace: 'nowrap' }}>
              隐患总数 = 已整改 + 整改中
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); setHazardDetailPage(0); setShowHazardDetail(true) }}
              style={{
                width: 56,
                padding: '2px 0',
                border: '1px solid #6B7280',
                borderRadius: 4,
                background: '#FFF',
                color: '#374151',
                fontSize: 10,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                lineHeight: 1,
              }}
              onMouseEnter={e => { e.currentTarget.style.background = '#F3F4F6' }}
              onMouseLeave={e => { e.currentTarget.style.background = '#FFF' }}
            >
              查看明细
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flex: 1 }}>
            <KpiCard
              selectedKpi={selectedKpi}
              setSelectedKpi={setSelectedKpi}
              item={{ key: 'hazard', label: '隐患总数', value: kpiTotals.hazard, unit: '条', color: '#374151', tip: '点击查看隐患总数明细' }}
              compact
              mom={kpiTotals.hazardMoM}
              onCustomClick={() => { setHazardDetailPage(0); setShowHazardDetail(true) }}
            />
            <KpiCard
              selectedKpi={selectedKpi}
              setSelectedKpi={setSelectedKpi}
              item={{ key: 'closed', label: '已整改', value: kpiTotals.closed, unit: '条', color: '#059669' }}
              compact
              mom={kpiTotals.closedMoM}
            />
            <KpiCard
              selectedKpi={selectedKpi}
              setSelectedKpi={setSelectedKpi}
              item={{ key: 'inProgress', label: '整改中', value: kpiTotals.inProgress, unit: '条', color: '#D97706' }}
              compact
            />
          </div>
        </div>

        {/* 重大隐患统计组 */}
        <div style={{
          flex: 1,
          border: '1px solid #FECACA',
          borderRadius: 8,
          background: '#FFF5F5',
          padding: '8px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          minWidth: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 4, borderBottom: '1px dashed #FECACA' }}>
            <div style={{ width: 56 }} />
            <div style={{ fontSize: 11, color: '#991B1B', textAlign: 'center', fontWeight: 600, whiteSpace: 'nowrap' }}>
              重大隐患总数 = 已整改 + 整改中
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); setSeriousDetailPage(0); setShowSeriousDetail(true) }}
              style={{
                width: 56,
                padding: '2px 0',
                border: '1px solid #DC2626',
                borderRadius: 4,
                background: '#FFF',
                color: '#991B1B',
                fontSize: 10,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                lineHeight: 1,
              }}
              onMouseEnter={e => { e.currentTarget.style.background = '#FEF2F2' }}
              onMouseLeave={e => { e.currentTarget.style.background = '#FFF' }}
            >
              查看明细
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flex: 1 }}>
            <KpiCard
              selectedKpi={selectedKpi}
              setSelectedKpi={setSelectedKpi}
              item={{ key: 'serious', label: '重大隐患总数', value: kpiTotals.serious, unit: '条', color: '#DC2626', tip: '点击查看重大隐患总数明细' }}
              compact
              mom={kpiTotals.seriousMoM}
              onCustomClick={() => { setSeriousDetailPage(0); setShowSeriousDetail(true) }}
            />
            <KpiCard
              selectedKpi={selectedKpi}
              setSelectedKpi={setSelectedKpi}
              item={{ key: 'seriousClosed', label: '重大隐患已整改', value: kpiTotals.seriousClosed, unit: '条', color: '#059669' }}
              compact
              mom={kpiTotals.seriousClosedMoM}
            />
            <KpiCard
              selectedKpi={selectedKpi}
              setSelectedKpi={setSelectedKpi}
              item={{ key: 'seriousInProgress', label: '重大隐患整改中', value: kpiTotals.seriousInProgress, unit: '条', color: '#D97706' }}
              compact
            />
          </div>
        </div>
      </div>

      {/* 日常监管图表（概览 / 五维分析 / 占比分析）：从「日常监管」tab 迁至总指标下方、维度页签上方 */}
      <div style={{ background: 'white', border: '1px solid #E5E7EB', borderRadius: 8, padding: '4px 16px', marginBottom: 16 }}>
        <DailySupervisionDimension filters={dailyChartFilters} options={dailyChartOptions} />
      </div>
        </>
      )}

      {/* ─── 应急消防管理站看板 - 修改记录弹窗 ──────────────────── */}
      {showChangelog && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 9999,
        }}
          onClick={() => { setShowChangelog(false); setEditingId(null) }}
        >
          <div style={{
            background: 'white', borderRadius: 10, boxShadow: '0 8px 40px rgba(0,0,0,0.15)',
            width: 520, maxHeight: '70vh', overflow: 'auto', padding: '24px 28px',
          }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#111827' }}>📝 修改记录</div>
                <button
                  onClick={handleNewChangeLog}
                  style={{
                    padding: '3px 10px', fontSize: 12, borderRadius: 4, border: '1px solid #D1D5DB',
                    background: 'white', color: '#4F46E5', cursor: 'pointer', fontWeight: 500,
                  }}
                >
                  + 新增
                </button>
              </div>
              <button
                onClick={() => { setShowChangelog(false); setEditingId(null) }}
                style={{ border: 'none', background: 'none', fontSize: 18, color: '#9CA3AF', cursor: 'pointer', padding: 0, lineHeight: 1 }}
              >✕</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {changeLogItems.map(item => (
                <div key={item.id} style={{
                  padding: '12px 14px', background: '#F9FAFB', borderRadius: 8,
                  borderLeft: '3px solid #4F46E5',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                      <span style={{ fontSize: 12, color: '#9CA3AF' }}>{item.date}</span>
                      <span style={{
                        fontSize: 11, padding: '1px 8px', borderRadius: 3,
                        background: '#EEF2FF', color: '#4F46E5', fontWeight: 500,
                      }}>
                        {item.location}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      onClick={() => {
                        if (editingId === item.id) {
                          handleSaveChangeLog(item.id)
                        } else {
                          setEditingId(item.id)
                          setEditText(item.content)
                          setEditDate(item.date)
                          setEditLocation(item.location)
                        }
                      }}
                      style={{
                        padding: '2px 8px', fontSize: 11, borderRadius: 4, border: 'none',
                        background: editingId === item.id ? '#4F46E5' : '#EEF2FF',
                        color: editingId === item.id ? 'white' : '#4F46E5',
                        cursor: 'pointer', fontWeight: 500,
                      }}
                    >
                      {editingId === item.id ? '保存' : '编辑'}
                    </button>
                    {editingId === item.id && (
                      <button
                        onClick={() => setEditingId(null)}
                        style={{
                          padding: '2px 8px', fontSize: 11, borderRadius: 4, border: '1px solid #D1D5DB',
                          background: 'white', color: '#6B7280', cursor: 'pointer', fontWeight: 400,
                        }}
                      >
                        取消
                      </button>
                    )}
                    </div>
                  </div>
                  {editingId === item.id ? (
                    <div>
                      {item.editing && (
                        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                          <input
                            value={editDate}
                            onChange={e => setEditDate(e.target.value)}
                            placeholder="日期 (YYYY-MM-DD)"
                            style={{
                              flex: 1, padding: '4px 8px', border: '1px solid #D1D5DB', borderRadius: 4,
                              fontSize: 12, color: '#374151', outline: 'none', fontFamily: 'inherit',
                            }}
                          />
                          <input
                            value={editLocation}
                            onChange={e => setEditLocation(e.target.value)}
                            placeholder="模块名称"
                            style={{
                              flex: 1, padding: '4px 8px', border: '1px solid #D1D5DB', borderRadius: 4,
                              fontSize: 12, color: '#374151', outline: 'none', fontFamily: 'inherit',
                            }}
                          />
                        </div>
                      )}
                      <textarea
                        value={editText}
                        onChange={e => setEditText(e.target.value)}
                        placeholder="输入修改内容..."
                        style={{
                          width: '100%', minHeight: 80, padding: '8px 10px',
                          border: '1px solid #D1D5DB', borderRadius: 6, fontSize: 13,
                          color: '#374151', lineHeight: 1.6, resize: 'vertical',
                          outline: 'none', fontFamily: 'inherit',
                        }}
                        autoFocus
                      />
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: '#374151', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                      {item.content}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button
                onClick={() => { setShowChangelog(false); setEditingId(null) }}
                style={{
                  padding: '6px 20px', border: 'none', borderRadius: 6,
                  background: '#4F46E5', color: 'white', fontSize: 13, cursor: 'pointer',
                }}
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 检查次数明细弹窗 */}
      {showCheckDetail && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
          onClick={() => setShowCheckDetail(false)}
        >
          <div
            style={{ background: 'white', borderRadius: 10, width: 'min(960px, 100%)', maxHeight: '86vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderBottom: '1px solid #E5E7EB' }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>检查次数明细</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 12, color: '#6B7280' }}>共 {checkDetails.length} 条（检查次数合计 8,240 次）</span>
                <button
                  onClick={exportCheckDetails}
                  style={{ border: '1px solid #4F46E5', background: '#EEF2FF', color: '#4F46E5', fontSize: 12, fontWeight: 600, borderRadius: 6, padding: '5px 12px', cursor: 'pointer' }}
                >导出 CSV</button>
                <button onClick={() => setShowCheckDetail(false)} style={{ border: 'none', background: 'transparent', fontSize: 20, lineHeight: 1, color: '#9CA3AF', cursor: 'pointer' }}>×</button>
              </div>
            </div>
            <div style={{ overflow: 'auto', padding: 0 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#F9FAFB', position: 'sticky', top: 0, zIndex: 1 }}>
                    {([
                      { label: '序号', key: 'seq' as const },
                      { label: '检查类型', key: 'type' as const },
                      { label: '企业名称', key: 'name' as const },
                      { label: '社会信用代码', key: 'creditCode' as const },
                      { label: '检查人 / 执行人', key: 'inspector' as const },
                      { label: '检查时间', key: 'time' as const },
                      { label: '是否办结', key: 'closed' as const },
                    ]).map(col => {
                      const active = checkDetailSortKey === col.key
                      return (
                        <th
                          key={col.key}
                          onClick={() => toggleSort(col.key)}
                          style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 600, color: active ? '#4F46E5' : '#374151', borderBottom: '2px solid #E5E7EB', whiteSpace: 'nowrap', cursor: 'pointer', userSelect: 'none' }}
                        >
                          {col.label}
                          <span style={{ marginLeft: 4, fontSize: 10, color: active ? '#4F46E5' : '#9CA3AF' }}>
                            {active ? (checkDetailSortDir === 'asc' ? '▲' : '▼') : '⇅'}
                          </span>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {checkDetailPaged.map((d, i) => (
                    <tr key={i} style={{ background: i % 2 ? '#FFFFFF' : '#FCFCFD' }}>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: '#6B7280', borderBottom: '1px solid #F0F0F0' }}>{d.seq}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', borderBottom: '1px solid #F0F0F0' }}>
                        <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600, color: d.type === '远程监管' ? '#B45309' : '#92400E', background: d.type === '远程监管' ? '#FEF3C7' : '#FDE68A' }}>{d.type}</span>
                      </td>
                      <td style={{ padding: '8px 12px', textAlign: 'left', color: '#111827', borderBottom: '1px solid #F0F0F0', whiteSpace: 'nowrap' }}>{d.name}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', fontFamily: 'monospace', fontSize: 11, color: '#4B5563', borderBottom: '1px solid #F0F0F0', whiteSpace: 'nowrap' }}>{d.creditCode}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: '#374151', borderBottom: '1px solid #F0F0F0', whiteSpace: 'nowrap' }}>{d.inspector}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: '#4B5563', borderBottom: '1px solid #F0F0F0', whiteSpace: 'nowrap' }}>{d.time}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', borderBottom: '1px solid #F0F0F0' }}>
                        <span style={{ color: d.closed === '是' ? '#059669' : '#DC2626', fontWeight: 600 }}>{d.closed}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 18px', borderTop: '1px solid #E5E7EB' }}>
              <span style={{ fontSize: 12, color: '#6B7280' }}>
                第 {checkDetailPage + 1} / {checkDetailPages} 页 · 每页 {CHECK_PAGE_SIZE} 条
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  disabled={checkDetailPage <= 0}
                  onClick={() => setCheckDetailPage(0)}
                  style={{ border: '1px solid #D1D5DB', background: checkDetailPage <= 0 ? '#F3F4F6' : 'white', color: checkDetailPage <= 0 ? '#9CA3AF' : '#374151', fontSize: 12, borderRadius: 6, padding: '4px 10px', cursor: checkDetailPage <= 0 ? 'not-allowed' : 'pointer' }}
                >首页</button>
                <button
                  disabled={checkDetailPage <= 0}
                  onClick={() => setCheckDetailPage(p => Math.max(0, p - 1))}
                  style={{ border: '1px solid #D1D5DB', background: checkDetailPage <= 0 ? '#F3F4F6' : 'white', color: checkDetailPage <= 0 ? '#9CA3AF' : '#374151', fontSize: 12, borderRadius: 6, padding: '4px 10px', cursor: checkDetailPage <= 0 ? 'not-allowed' : 'pointer' }}
                >上一页</button>
                {Array.from({ length: checkDetailPages }, (_, p) => (
                  <button
                    key={p}
                    onClick={() => setCheckDetailPage(p)}
                    style={{ minWidth: 30, border: '1px solid ' + (p === checkDetailPage ? '#4F46E5' : '#D1D5DB'), background: p === checkDetailPage ? '#4F46E5' : 'white', color: p === checkDetailPage ? 'white' : '#374151', fontSize: 12, borderRadius: 6, padding: '4px 8px', cursor: 'pointer' }}
                  >{p + 1}</button>
                ))}
                <button
                  disabled={checkDetailPage >= checkDetailPages - 1}
                  onClick={() => setCheckDetailPage(p => Math.min(checkDetailPages - 1, p + 1))}
                  style={{ border: '1px solid #D1D5DB', background: checkDetailPage >= checkDetailPages - 1 ? '#F3F4F6' : 'white', color: checkDetailPage >= checkDetailPages - 1 ? '#9CA3AF' : '#374151', fontSize: 12, borderRadius: 6, padding: '4px 10px', cursor: checkDetailPage >= checkDetailPages - 1 ? 'not-allowed' : 'pointer' }}
                >下一页</button>
                <button
                  disabled={checkDetailPage >= checkDetailPages - 1}
                  onClick={() => setCheckDetailPage(checkDetailPages - 1)}
                  style={{ border: '1px solid #D1D5DB', background: checkDetailPage >= checkDetailPages - 1 ? '#F3F4F6' : 'white', color: checkDetailPage >= checkDetailPages - 1 ? '#9CA3AF' : '#374151', fontSize: 12, borderRadius: 6, padding: '4px 10px', cursor: checkDetailPage >= checkDetailPages - 1 ? 'not-allowed' : 'pointer' }}
                >末页</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 隐患总数明细弹窗 */}
      {showHazardDetail && (
        <HazardDetailModal
          title="隐患总数明细"
          rows={hazardDetailPaged}
          total={hazardDetails.length}
          columns={hazardDetailColumns}
          sortKey={hazardDetailSortKey}
          sortDir={hazardDetailSortDir}
          onToggleSort={toggleHazardSort}
          page={hazardDetailPage}
          pages={hazardDetailPages}
          onPage={setHazardDetailPage}
          onClose={() => setShowHazardDetail(false)}
          onExport={exportHazardDetails}
          accent="#4F46E5"
        />
      )}

      {/* 重大隐患总数明细弹窗 */}
      {showSeriousDetail && (
        <HazardDetailModal
          title="重大隐患总数明细"
          rows={seriousDetailPaged}
          total={seriousDetails.length}
          columns={hazardDetailColumns}
          sortKey={seriousDetailSortKey}
          sortDir={seriousDetailSortDir}
          onToggleSort={toggleSeriousSort}
          page={seriousDetailPage}
          pages={seriousDetailPages}
          onPage={setSeriousDetailPage}
          onClose={() => setShowSeriousDetail(false)}
          onExport={exportSeriousDetails}
          accent="#DC2626"
        />
      )}

      </div>
    </div>
  )
}

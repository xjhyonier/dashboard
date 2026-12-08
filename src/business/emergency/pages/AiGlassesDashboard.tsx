import { useState, useMemo, useEffect } from 'react'
import { PageShell, PageHeader, SectionBlock } from '../../../components/layout'
import { exportToCSV, exportButtonStyle } from './components/exportUtils'
import { HazardTrendChart } from './components/TrendCharts'
import { TagHazardAnalysis } from './components/TagHazardAnalysis'

// ─── 通用样式 ─────────────────────────────────────────────────────────────
const th: React.CSSProperties = {
  padding: '6px 8px',
  background: '#F3F4F6',
  fontWeight: 600,
  fontSize: 12,
  color: '#374151',
  borderBottom: '2px solid #E5E7EB',
  borderRight: '1px solid #E5E7EB',
  whiteSpace: 'nowrap',
  textAlign: 'center',
}

const td = (extra?: React.CSSProperties): React.CSSProperties => ({
  padding: '5px 8px',
  fontSize: 12,
  color: '#374151',
  borderBottom: '1px solid #F3F4F6',
  borderRight: '1px solid #F3F4F6',
  verticalAlign: 'middle',
  ...extra,
})

// ─── 单元格明细弹窗（重大隐患 / 已推送隐患）参考综合态势总览查看明细弹窗 ────────
type CellDetailKind = 'major' | 'pushed'

interface CellHazardDetail {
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

const DETAIL_ENT_NAMES = [
  '华兴科技有限公司', '宏达物流有限公司', '金桥物业管理有限公司', '瑞安消防设备有限公司',
  '远大金属制品有限公司', '嘉禾置业有限公司', '通达机械制造有限公司', '万佳商贸有限公司',
  '鑫源化工有限公司', '长虹电子科技有限公司', '中盛建设集团有限公司', '恒力纺织有限公司',
]
const DETAIL_DESCS = [
  '灭火器配置不足或已过期失效', '消防通道被货物占用堵塞', '电气线路私拉乱接未穿管保护',
  '安全出口数量不足或被锁闭', '应急照明和疏散指示标志损坏', '易燃物品堆放区未配置灭火器材',
  '安全出口锁闭，应急照明损坏', '动火作业未办理审批手续', '危化品仓储未落实通风防爆措施',
  '消防控制室值班人员脱岗', '疏散楼梯间堆放杂物影响通行', '油烟管道未定期清洗存在火灾隐患',
  '电动自行车违规在室内充电', '防火门闭门器损坏无法正常关闭',
]
const DETAIL_LEVELS = ['重大隐患', '较大隐患', '一般隐患']
const DETAIL_STATUSES = ['已整改', '整改中', '待整改', '已逾期']
const CELL_DETAIL_PAGE_SIZE = 10

function genCellHazardDetails(seed: string, kind: CellDetailKind, count = 42): CellHazardDetail[] {
  const base = hashStr(seed)
  const list: CellHazardDetail[] = []
  for (let i = 0; i < count; i++) {
    const h = base + i * 7919
    const name = DETAIL_ENT_NAMES[(h + i) % DETAIL_ENT_NAMES.length]
    const creditCode = '9133' + String(((h >>> 2) % 1e14)).padStart(14, '0').slice(0, 14)
    const description = DETAIL_DESCS[(h >>> 3) % DETAIL_DESCS.length]
    const level = kind === 'major' ? '重大隐患' : DETAIL_LEVELS[(h >>> 5) % DETAIL_LEVELS.length]
    const status = kind === 'pushed'
      ? (DETAIL_STATUSES[(h >>> 7) % DETAIL_STATUSES.length])
      : (DETAIL_STATUSES[(h >>> 7) % 2] === '待整改' ? '整改中' : DETAIL_STATUSES[(h >>> 7) % 2])
    const mon = ((h >>> 9) % 8) + 1
    const day = 1 + ((h >>> 11) % 24)
    const discoveredAt = `2026-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const dlDays = 15 + (i % 45)
    const dl = new Date(2026, mon - 1, day + dlDays)
    const deadline = `${dl.getFullYear()}-${String(dl.getMonth() + 1).padStart(2, '0')}-${String(dl.getDate()).padStart(2, '0')}`
    const overdueDays = status === '已逾期' ? 1 + (i % 30) : 0
    list.push({ seq: i + 1, name, creditCode, description, level, status, discoveredAt, deadline, overdueDays })
  }
  return list
}

const cellDetailColumns: { label: string; key: keyof CellHazardDetail }[] = [
  { label: '序号', key: 'seq' },
  { label: '企业名称', key: 'name' },
  { label: '社会信用代码', key: 'creditCode' },
  { label: '隐患描述', key: 'description' },
  { label: '隐患等级', key: 'level' },
  { label: '状态', key: 'status' },
  { label: '发现时间', key: 'discoveredAt' },
  { label: '整改期限', key: 'deadline' },
  { label: '逾期天数', key: 'overdueDays' },
]

const cellDetailBtnStyle = (disabled: boolean): React.CSSProperties => ({
  border: '1px solid #D1D5DB',
  background: disabled ? '#F3F4F6' : 'white',
  color: disabled ? '#9CA3AF' : '#374151',
  fontSize: 12, borderRadius: 6, padding: '4px 10px',
  cursor: disabled ? 'not-allowed' : 'pointer',
})

function CellDetailModal({ title, rows, total, sortKey, sortDir, onToggleSort, page, pages, onPage, onClose, onExport, accent }: {
  title: string
  rows: CellHazardDetail[]
  total: number
  sortKey: keyof CellHazardDetail | null
  sortDir: 'asc' | 'desc'
  onToggleSort: (k: keyof CellHazardDetail) => void
  page: number
  pages: number
  onPage: (p: number) => void
  onClose: () => void
  onExport: () => void
  accent: string
}) {
  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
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
            <button onClick={onExport} style={{ border: `1px solid ${accent}`, background: '#EEF2FF', color: accent, fontSize: 12, fontWeight: 600, borderRadius: 6, padding: '5px 12px', cursor: 'pointer' }}>导出 CSV</button>
            <button onClick={onClose} style={{ border: 'none', background: 'transparent', fontSize: 20, lineHeight: 1, color: '#9CA3AF', cursor: 'pointer' }}>×</button>
          </div>
        </div>
        <div style={{ overflow: 'auto', padding: 0 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: '#F9FAFB', position: 'sticky', top: 0, zIndex: 1 }}>
                {cellDetailColumns.map(col => {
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
                  {cellDetailColumns.map(col => (
                    <td
                      key={col.key}
                      style={{ padding: '8px 12px', textAlign: col.key === 'name' || col.key === 'description' ? 'left' : 'center', color: '#374151', borderBottom: '1px solid #F0F0F0', whiteSpace: col.key === 'description' ? 'normal' : 'nowrap' }}
                    >
                      {col.key === 'level' ? (
                        <span style={{ color: d.level === '重大隐患' ? '#DC2626' : d.level === '较大隐患' ? '#D97706' : '#6B7280', fontWeight: 600 }}>{d.level}</span>
                      ) : col.key === 'status' ? (
                        <span style={{ color: d.status === '已逾期' ? '#DC2626' : d.status === '已整改' ? '#059669' : '#D97706', fontWeight: 600 }}>{d.status}</span>
                      ) : col.key === 'overdueDays' ? (
                        <span style={{ color: '#374151' }}>{d.overdueDays}</span>
                      ) : String(d[col.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 18px', borderTop: '1px solid #E5E7EB' }}>
          <span style={{ fontSize: 12, color: '#6B7280' }}>第 {page + 1} / {pages} 页 · 每页 {CELL_DETAIL_PAGE_SIZE} 条</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button disabled={page <= 0} onClick={() => onPage(0)} style={cellDetailBtnStyle(page <= 0)}>首页</button>
            <button disabled={page <= 0} onClick={() => onPage(Math.max(0, page - 1))} style={cellDetailBtnStyle(page <= 0)}>上一页</button>
            {Array.from({ length: pages }, (_, p) => (
              <button key={p} onClick={() => onPage(p)} style={{ minWidth: 30, border: '1px solid ' + (p === page ? accent : '#D1D5DB'), background: p === page ? accent : 'white', color: p === page ? 'white' : '#374151', fontSize: 12, borderRadius: 6, padding: '4px 8px', cursor: 'pointer' }}>{p + 1}</button>
            ))}
            <button disabled={page >= pages - 1} onClick={() => onPage(Math.min(pages - 1, page + 1))} style={cellDetailBtnStyle(page >= pages - 1)}>下一页</button>
            <button disabled={page >= pages - 1} onClick={() => onPage(pages - 1)} style={cellDetailBtnStyle(page >= pages - 1)}>末页</button>
          </div>
        </div>
      </div>
    </div>
  )
}

// 确定性哈希（mock 数据按 key 稳定生成）
function hashStr(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0
  }
  return h
}

// ─── 统计表行结构 ────────────────────────────────────────────────────────
interface StatRow {
  dept?: string        // 所属部门（检查人员统计表用，位于统计对象右侧）
  统计对象: string
  检查次数: number
  检查户数: number
  发现隐患: number
  重大隐患: number
  重大隐患已整改: number
  已推送隐患: number
  已整改隐患: number
  隐患整改率: string // 'xx.x%' 或 '-'
  indent?: number     // 缩进层级：0/缺省=一级，1=子项（如手机看/AR眼镜看属 AI巡查）
  isGroup?: boolean   // 组行（如 AI巡查，数值=子项之和）
}

// 按 key 生成一行统计（确定性）
function genStat(name: string): Omit<StatRow, '统计对象'> {
  const h = hashStr(name)
  const 检查次数 = 600 + (h % 1400)
  const 检查户数 = Math.round(检查次数 * (0.6 + ((h >> 3) % 30) / 100))
  const 发现隐患 = Math.round(检查次数 * (0.4 + ((h >> 5) % 25) / 100))
  const 重大隐患 = h % 18
  const 重大隐患已整改 = Math.round(重大隐患 * (0.4 + ((h >> 7) % 60) / 100))
  const 已推送隐患 = Math.round(发现隐患 * (0.5 + ((h >> 9) % 40) / 100))
  const 已整改隐患 = Math.round(发现隐患 * (0.6 + ((h >> 11) % 35) / 100))
  const 隐患整改率 = 发现隐患 === 0 ? '-' : `${((已整改隐患 / 发现隐患) * 100).toFixed(1)}%`
  return { 检查次数, 检查户数, 发现隐患, 重大隐患, 重大隐患已整改, 已推送隐患, 已整改隐患, 隐患整改率 }
}

// 合计行（加和；整改率由合计的 已整改/发现 重算）
function sumRows(rows: Omit<StatRow, '统计对象'>[]): Omit<StatRow, '统计对象'> {
  const r = rows.reduce(
    (acc, x) => ({
      检查次数: acc.检查次数 + x.检查次数,
      检查户数: acc.检查户数 + x.检查户数,
      发现隐患: acc.发现隐患 + x.发现隐患,
      重大隐患: acc.重大隐患 + x.重大隐患,
      重大隐患已整改: acc.重大隐患已整改 + x.重大隐患已整改,
      已推送隐患: acc.已推送隐患 + x.已推送隐患,
      已整改隐患: acc.已整改隐患 + x.已整改隐患,
      隐患整改率: '',
    }),
    { 检查次数: 0, 检查户数: 0, 发现隐患: 0, 重大隐患: 0, 重大隐患已整改: 0, 已推送隐患: 0, 已整改隐患: 0, 隐患整改率: '' }
  )
  r.隐患整改率 = r.发现隐患 === 0 ? '-' : `${((r.已整改隐患 / r.发现隐患) * 100).toFixed(1)}%`
  return r
}

// ─── 统计表组件（各检查方式隐患统计表 / 检查人员统计表 共用） ──────────────────
// pageSize 不传则不分页；传值时每页固定行数，合计行始终固定在表格底部不参与分页
function StatTable({ rows, firstColLabel = '统计对象', showDept = false, pageSize, onCellDetail }: { rows: StatRow[]; firstColLabel?: string; showDept?: boolean; pageSize?: number; onCellDetail?: (kind: CellDetailKind, objectName: string) => void }) {
  const [page, setPage] = useState(1)

  const totalRow = useMemo(() => rows.find(r => r.统计对象 === '合计'), [rows])
  const dataRows = useMemo(() => pageSize ? rows.filter(r => r.统计对象 !== '合计') : rows, [rows, pageSize])
  const totalPages = pageSize ? Math.max(1, Math.ceil(dataRows.length / pageSize)) : 1
  const pagedRows = pageSize ? dataRows.slice((page - 1) * pageSize, page * pageSize) : dataRows
  // 分页时合计行固定在底部
  const bodyRows = pageSize && totalRow ? [...pagedRows, totalRow] : pagedRows

  // 筛选变化导致行数减少时，把页码钳制回有效范围
  useEffect(() => { if (page > totalPages) setPage(totalPages) }, [page, totalPages])

  const renderRow = (r: StatRow, i: number) => {
    const isTotal = r.统计对象 === '合计'
    const isSub = (r.indent ?? 0) > 0
    const namePadLeft = isSub ? 28 : 8
    const subPrefix = isSub ? '└ ' : ''
    return (
      <tr key={r.统计对象} style={{ background: isTotal ? '#F9FAFB' : i % 2 === 0 ? 'white' : '#FAFBFC' }}>
        <td style={{ ...td({ textAlign: 'left', fontWeight: isTotal ? 700 : r.isGroup ? 600 : isSub ? 400 : 500, color: isTotal ? '#111827' : isSub ? '#6B7280' : '#374151', paddingLeft: namePadLeft }) }}>{subPrefix}{r.统计对象}</td>
        {showDept && <td style={{ ...td({ textAlign: 'left', fontWeight: isTotal ? 700 : 400, color: isTotal ? '#111827' : isSub ? '#9CA3AF' : '#6B7280' }) }}>{r.dept || '-'}</td>}
        <td style={td({ textAlign: 'center', fontWeight: isTotal ? 600 : r.isGroup ? 600 : 400, color: '#374151' })}>{r.检查次数.toLocaleString()}</td>
        <td style={td({ textAlign: 'center', color: '#374151' })}>{r.检查户数.toLocaleString()}</td>
        <td style={td({ textAlign: 'center', color: '#374151' })}>{r.发现隐患.toLocaleString()}</td>
        <td style={{ ...td({ textAlign: 'center', color: r.重大隐患 > 0 ? '#DC2626' : '#374151', fontWeight: r.重大隐患 > 0 ? 600 : 400 }) }}>
          {onCellDetail && !isTotal ? (
            <span
              onClick={() => onCellDetail('major', r.统计对象)}
              title="查看重大隐患明细"
              style={{ cursor: 'pointer', borderBottom: '1px dashed #DC2626' }}
            >{r.重大隐患.toLocaleString()}</span>
          ) : r.重大隐患.toLocaleString()}
        </td>
        <td style={td({ textAlign: 'center', color: '#374151' })}>{r.重大隐患已整改.toLocaleString()}</td>
        <td style={td({ textAlign: 'center', color: '#374151' })}>
          {onCellDetail && !isTotal ? (
            <span
              onClick={() => onCellDetail('pushed', r.统计对象)}
              title="查看已推送隐患明细"
              style={{ cursor: 'pointer', borderBottom: '1px dashed #4F46E5' }}
            >{r.已推送隐患.toLocaleString()}</span>
          ) : r.已推送隐患.toLocaleString()}
        </td>
        <td style={td({ textAlign: 'center', color: '#374151' })}>{r.已整改隐患.toLocaleString()}</td>
        <td style={{ ...td({ textAlign: 'center', fontWeight: 600, color: '#374151', borderRight: 'none' }) }}>{r.隐患整改率}</td>
      </tr>
    )
  }

  const pagerBtn = (label: string, onClick: () => void, disabled: boolean, active = false) => (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: '4px 10px',
        border: '1px solid',
        borderColor: active ? '#4F46E5' : '#D1D5DB',
        borderRadius: 4,
        background: active ? '#EEF2FF' : disabled ? '#F3F4F6' : 'white',
        color: active ? '#4F46E5' : disabled ? '#9CA3AF' : '#374151',
        cursor: disabled ? 'not-allowed' : 'pointer',
        fontSize: 12,
        fontWeight: active ? 600 : 400,
      }}
    >
      {label}
    </button>
  )

  return (
    <div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: 'left', minWidth: 130 }}>{firstColLabel}</th>
              {showDept && <th style={{ ...th, textAlign: 'left', minWidth: 110 }}>所属部门</th>}
              <th style={th}>检查次数</th>
              <th style={th}>检查户数</th>
              <th style={th}>发现隐患</th>
              <th style={th}>重大隐患</th>
              <th style={th}>重大隐患已整改</th>
              <th style={th}>已推送隐患</th>
              <th style={th}>已整改隐患</th>
              <th style={{ ...th, borderRight: 'none' }}>隐患整改率</th>
            </tr>
          </thead>
          <tbody>{bodyRows.map(renderRow)}</tbody>
        </table>
      </div>
      {pageSize && totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, padding: '8px 0' }}>
          <div style={{ fontSize: 12, color: '#6B7280' }}>
            共 {dataRows.length} 条，当前第 {page} / {totalPages} 页
          </div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            {pagerBtn('首页', () => setPage(1), page === 1)}
            {pagerBtn('上一页', () => setPage(p => Math.max(1, p - 1)), page === 1)}
            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
              let pageNum: number
              if (totalPages <= 5) pageNum = i + 1
              else if (page <= 3) pageNum = i + 1
              else if (page >= totalPages - 2) pageNum = totalPages - 4 + i
              else pageNum = page - 2 + i
              return <span key={pageNum}>{pagerBtn(String(pageNum), () => setPage(pageNum), false, page === pageNum)}</span>
            })}
            {pagerBtn('下一页', () => setPage(p => Math.min(totalPages, p + 1)), page === totalPages)}
            {pagerBtn('末页', () => setPage(totalPages), page === totalPages)}
          </div>
        </div>
      )}
    </div>
  )
}

// 表头列定义（导出用；人员表「检查人员」列在前、「所属部门」列在后，首列标签按表切换：检查方式 / 检查人员）
const EXPORT_COLUMNS = (firstColLabel: string, showDept = false) => [
  { key: '统计对象' as const, label: firstColLabel },
  ...(showDept ? [{ key: 'dept' as const, label: '所属部门' }] : []),
  { key: '检查次数' as const, label: '检查次数' },
  { key: '检查户数' as const, label: '检查户数' },
  { key: '发现隐患' as const, label: '发现隐患' },
  { key: '重大隐患' as const, label: '重大隐患' },
  { key: '重大隐患已整改' as const, label: '重大隐患已整改' },
  { key: '已推送隐患' as const, label: '已推送隐患' },
  { key: '已整改隐患' as const, label: '已整改隐患' },
  { key: '隐患整改率' as const, label: '隐患整改率' },
]

// ─── 全局筛选定义 ────────────────────────────────────────────────────────
type TimeRange = 'today' | 'yesterday' | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'custom'

const TIME_OPTIONS: { value: TimeRange; label: string }[] = [
  { value: 'today', label: '今日' },
  { value: 'yesterday', label: '昨日' },
  { value: 'thisWeek', label: '本周' },
  { value: 'lastWeek', label: '上周' },
  { value: 'thisMonth', label: '本月' },
  { value: 'lastMonth', label: '上月' },
  { value: 'custom', label: '自定义' },
]

// 单一下拉内用缩进展示层级：AI巡查 为父级，手机看 / AR眼镜看 为其子项
const METHOD_OPTIONS = [
  { value: '全部', label: '全部' },
  { value: '随手拍', label: '随手拍' },
  { value: 'AI巡查', label: 'AI巡查（含全部子项）' },
  { value: '手机看', label: '\u3000└ 手机看' },
  { value: 'AR眼镜看', label: '\u3000└ AR眼镜看' },
  { value: '离线报送', label: '离线报送' },
]

// 隐患等级选项（驱动下方「隐患详情」表格；值对应 Hazard.level）
const HAZARD_LEVEL_OPTIONS = [
  { value: 'all', label: '全部等级' },
  { value: '重大隐患', label: '重大事故隐患' },
  { value: '一般隐患', label: '一般事故隐患' },
]

// 风险等级选项（全局筛选）
const RISK_LEVEL_OPTIONS = [
  { value: 'all', label: '全部风险' },
  { value: 'major', label: '重大风险' },
  { value: 'high', label: '较大风险' },
  { value: 'medium', label: '一般风险' },
  { value: 'low', label: '低风险' },
]

interface Filters {
  timeRange: TimeRange
  dateFrom: string
  dateTo: string
  dept: string
  method: string
  hazardLevel: string
  riskLevel: string
}

const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// 快捷时间区间
function quickRange(key: Exclude<TimeRange, 'custom'>): { from: string; to: string } {
  const now = new Date()
  let from: Date, to: Date
  if (key === 'today') {
    from = new Date(now); to = new Date(now)
  } else if (key === 'yesterday') {
    from = new Date(now); from.setDate(now.getDate() - 1)
    to = new Date(from)
  } else if (key === 'thisWeek') {
    const day = now.getDay() === 0 ? 6 : now.getDay() - 1  // 周一=0
    from = new Date(now); from.setDate(now.getDate() - day)
    to = new Date(from); to.setDate(from.getDate() + 6)
  } else if (key === 'lastWeek') {
    const day = now.getDay() === 0 ? 6 : now.getDay() - 1
    to = new Date(now); to.setDate(now.getDate() - day - 1)
    from = new Date(to); from.setDate(to.getDate() - 6)
  } else if (key === 'thisMonth') {
    from = new Date(now.getFullYear(), now.getMonth(), 1)
    to = new Date(now)
  } else {
    from = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    to = new Date(now.getFullYear(), now.getMonth(), 0)
  }
  return { from: fmt(from), to: fmt(to) }
}

// 默认筛选：本周 + 全部部门 + 全部检查方式 + 全部隐患等级
function initialFilters(): Filters {
  const { from, to } = quickRange('thisWeek')
  return { timeRange: 'thisWeek', dateFrom: from, dateTo: to, dept: '全部', method: '全部', hazardLevel: 'all', riskLevel: 'all' }
}

// ─── 修改记录（本页独立存储，支持自定义编辑） ─────────────────────────────
interface ChangeLogItem {
  id: number
  date: string
  location: string
  content: string
  editing: boolean
}

function todayStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function AiGlassesDashboard() {
  // ─── 筛选条件：草稿(draft) 与 已生效(applied) 分离，点「查询」才生效 ──────
  const [draft, setDraft] = useState<Filters>(initialFilters)
  const [applied, setApplied] = useState<Filters>(initialFilters)
  const methodFilter = applied.method
  const deptFilter = applied.dept
  const hazardLevelFilter = applied.hazardLevel

  const onTimeChange = (v: TimeRange) => {
    if (v === 'custom') {
      setDraft(d => ({ ...d, timeRange: v }))
      return
    }
    const { from, to } = quickRange(v)
    setDraft(d => ({ ...d, timeRange: v, dateFrom: from, dateTo: to }))
  }
  const onQuery = () => setApplied(draft)
  const onReset = () => {
    const init = initialFilters()
    setDraft(init)
    setApplied(init)
  }

  // ─── 修改记录：默认内容为今天(2026-12-07)对本页的全部改动 ────────────────
  const changeLogDefault: ChangeLogItem[] = [
    {
      id: 29,
      date: '2026-12-08',
      location: '检查与隐患分析',
      content: '检查方式统计表、检查人员统计表、标签隐患分析统计表：数字列配色统一，除「重大隐患」列数字保留红色外，检查次数/检查户数/发现隐患/已整改隐患/整改中/隐患整改率等其余数字列均改为黑色',
      editing: false,
    },
    {
      id: 28,
      date: '2026-12-08',
      location: '检查与隐患分析',
      content: '1.「各检查方式产生的隐患统计表」更名为「检查方式统计表」\n2. 删除「隐患明细列表」「责任主体维度隐患统计」\n3. 检查方式统计表、检查人员统计表的「重大隐患」「已推送隐患」两列数字支持点击查看明细弹窗（含排序/分页/CSV 导出）',
      editing: false,
    },
    {
      id: 27,
      date: '2026-12-08',
      location: '检查与隐患分析',
      content: '全局筛选条件新增「风险等级」下拉（全部风险/重大/较大/一般/低风险）',
      editing: false,
    },
    {
      id: 26,
      date: '2026-12-08',
      location: '检查与隐患分析',
      content: '顶级页签「检查及隐患数据」更名为「检查与隐患分析」，页面标题同步更名',
      editing: false,
    },
    {
      id: 25,
      date: '2026-12-07',
      location: '检查及隐患数据',
      content: '「隐患明细列表」与「责任主体维度隐患统计」分页统一为 10 行/页，责任主体统计表改为全量数据分页展示',
      editing: false,
    },
    {
      id: 24,
      date: '2026-12-07',
      location: '检查及隐患数据',
      content: '「标签隐患分析统计表（非实时数据，隔日更新）」从平台底数总览迁入本页最下方，标签编辑/筛选功能保留',
      editing: false,
    },
    {
      id: 23,
      date: '2026-12-07',
      location: '检查及隐患数据',
      content: '本页标题右侧新增「修改记录」按钮与弹窗，支持日期/模块/内容自定义编辑及在线新增，持久化到 localStorage',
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
      location: '检查及隐患数据',
      content: '将「趋势分析」tab 的「近一年隐患数量趋势」图迁移至本页，放在筛选条件下方、「按检查方式统计」上方，并联动全局「隐患等级」筛选',
      editing: false,
    },
    {
      id: 19,
      date: '2026-12-07',
      location: '检查及隐患数据',
      content: '1. 将「隐患详情」tab 的隐患明细列表与责任主体维度隐患统计表迁移至本页，放在「按人员统计」表下方\n2. 全局筛选栏新增「隐患等级」下拉（全部/重大事故隐患/一般事故隐患），驱动下方隐患详情表格',
      editing: false,
    },
  ]

  const [changeLogItems, setChangeLogItems] = useState<ChangeLogItem[]>(() => {
    try {
      const saved = localStorage.getItem('checkHazard_changeLogItems')
      if (saved) {
        const items = JSON.parse(saved) as ChangeLogItem[]
        if (Array.isArray(items) && items.length > 0) {
          const existingIds = new Set(items.map(i => i.id))
          const missing = changeLogDefault.filter(d => !existingIds.has(d.id))
          if (missing.length > 0) {
            const merged = [...missing, ...items].sort((a, b) => b.id - a.id)
            localStorage.setItem('checkHazard_changeLogItems', JSON.stringify(merged))
            return merged
          }
          return items
        }
      }
    } catch { /* ignore */ }
    return changeLogDefault
  })
  const [showChangelog, setShowChangelog] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editDate, setEditDate] = useState('')
  const [editLocation, setEditLocation] = useState('')
  const [editText, setEditText] = useState('')

  const handleNewChangeLog = () => {
    const nextId = Math.max(...changeLogItems.map(i => i.id), 0) + 1
    const today = todayStr()
    const newEntry: ChangeLogItem = { id: nextId, date: today, location: '', content: '', editing: true }
    const updated = [newEntry, ...changeLogItems]
    setChangeLogItems(updated)
    setEditingId(nextId)
    setEditDate(today)
    setEditLocation('')
    setEditText('')
    localStorage.setItem('checkHazard_changeLogItems', JSON.stringify(updated))
  }

  const handleSaveChangeLog = (itemId: number) => {
    setChangeLogItems(prev => {
      const updated = prev.map(i =>
        i.id === itemId
          ? { ...i, date: editDate, location: editLocation, content: editText, editing: false }
          : i
      )
      localStorage.setItem('checkHazard_changeLogItems', JSON.stringify(updated))
      return updated
    })
    setEditingId(null)
  }

  // ─── 各检查方式产生的隐患统计表（层级：AI巡查 = 手机看 + AR眼镜看；合计不含重复） ──────
  const methodRows = useMemo<StatRow[]>(() => {
    // AI巡查 子项单独查看：仅该子项一行
    if (methodFilter === '手机看' || methodFilter === 'AR眼镜看') {
      const row = genStat(methodFilter)
      return [
        { 统计对象: methodFilter, ...row },
        { 统计对象: '合计', ...row },
      ]
    }
    // AI巡查（含全部子项）：组行 + 两个子项
    if (methodFilter === 'AI巡查') {
      const shouji = genStat('手机看')
      const arYanjing = genStat('AR眼镜看')
      const aiTotal = sumRows([shouji, arYanjing])
      return [
        { 统计对象: 'AI巡查', ...aiTotal, isGroup: true },
        { 统计对象: '手机看', ...shouji, indent: 1 },
        { 统计对象: 'AR眼镜看', ...arYanjing, indent: 1 },
        { 统计对象: '合计', ...aiTotal },
      ]
    }
    if (methodFilter !== '全部') {
      const row = genStat(methodFilter)
      return [
        { 统计对象: methodFilter, ...row },
        { 统计对象: '合计', ...row },
      ]
    }
    const suishoupai = genStat('随手拍')
    const shouji = genStat('手机看')
    const arYanjing = genStat('AR眼镜看')
    const lixian = genStat('离线报送')
    // AI巡查组行 = 两个子项之和
    const aiTotal = sumRows([shouji, arYanjing])
    // 合计 = 随手拍 + AI巡查(组) + 离线报送（不重复计子项）
    const grand = sumRows([suishoupai, aiTotal, lixian])
    return [
      { 统计对象: '随手拍', ...suishoupai },
      { 统计对象: 'AI巡查', ...aiTotal, isGroup: true },
      { 统计对象: '手机看', ...shouji, indent: 1 },
      { 统计对象: 'AR眼镜看', ...arYanjing, indent: 1 },
      { 统计对象: '离线报送', ...lixian },
      { 统计对象: '合计', ...grand },
    ]
  }, [methodFilter])

  // ─── 检查人员统计表（含所属部门；合计随部门/检查方式筛选重算） ────────────────
  const DEPTS = ['综合协调组', '监督检查组', '宣传培训组', '应急救援组']
  const PERSONNEL = [
    '雷重臣', '朱佳佳', '武佳恒', '林文', '曹维', '何纬乐', '刘思佳', '黑拉拉子',
    '陶检', '曹威', '余松霖', '徐伟', '李多海', '罗金元', '周济', '曹亚军',
    '王安睿', '田木基洛布', '刘亚磊', '刘瑞麟', '王科文', '于东旭', '贾义', '覃弘通', '李春',
  ]
  const personRows = useMemo<StatRow[]>(() => {
    // 选中具体检查方式时，按「人员+方式」重新生成确定性 mock（模拟每人该方式下的检查数据）
    const seedOf = (name: string, idx: number) =>
      methodFilter === '全部' ? `${name}-${idx}` : `${name}-${idx}-${methodFilter}`
    const detail = PERSONNEL
      .map((name, idx) => ({ dept: DEPTS[idx % DEPTS.length], name, idx }))
      .filter(p => deptFilter === '全部' || p.dept === deptFilter)
      .map(p => ({ dept: p.dept, 统计对象: p.name, ...genStat(seedOf(p.name, p.idx)) }))
    const total = sumRows(detail.map(d => {
      const { dept, 统计对象, ...rest } = d
      return rest
    }))
    return [...detail, { dept: '—', 统计对象: '合计', ...total }]
  }, [deptFilter, methodFilter])

  // ─── 单元格明细弹窗（重大隐患 / 已推送隐患）───────────────────────────────
  const [cellDetail, setCellDetail] = useState<{ kind: CellDetailKind; objectName: string } | null>(null)
  const [cellDetailPage, setCellDetailPage] = useState(0)
  const [cellDetailSortKey, setCellDetailSortKey] = useState<keyof CellHazardDetail | null>(null)
  const [cellDetailSortDir, setCellDetailSortDir] = useState<'asc' | 'desc'>('asc')
  const openCellDetail = (kind: CellDetailKind, objectName: string) => {
    setCellDetail({ kind, objectName })
    setCellDetailPage(0)
    setCellDetailSortKey(null)
    setCellDetailSortDir('asc')
  }
  const cellDetailRows = useMemo(
    () => cellDetail ? genCellHazardDetails(`${cellDetail.kind}-${cellDetail.objectName}`, cellDetail.kind) : [],
    [cellDetail]
  )
  const cellDetailSorted = useMemo(() => {
    if (!cellDetailSortKey) return cellDetailRows
    const key = cellDetailSortKey
    const dir = cellDetailSortDir === 'asc' ? 1 : -1
    return [...cellDetailRows].sort((a, b) => {
      const va = a[key], vb = b[key]
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir
      return String(va).localeCompare(String(vb), 'zh-Hans-CN') * dir
    })
  }, [cellDetailRows, cellDetailSortKey, cellDetailSortDir])
  const cellDetailPages = Math.max(1, Math.ceil(cellDetailSorted.length / CELL_DETAIL_PAGE_SIZE))
  const cellDetailPaged = cellDetailSorted.slice(cellDetailPage * CELL_DETAIL_PAGE_SIZE, cellDetailPage * CELL_DETAIL_PAGE_SIZE + CELL_DETAIL_PAGE_SIZE)
  const toggleCellDetailSort = (key: keyof CellHazardDetail) => {
    if (cellDetailSortKey === key) setCellDetailSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    else { setCellDetailSortKey(key); setCellDetailSortDir('asc') }
    setCellDetailPage(0)
  }
  const exportCellDetails = () => {
    if (!cellDetail) return
    const headers = cellDetailColumns.map(c => c.label)
    const rows = cellDetailRows.map(d => cellDetailColumns.map(c => d[c.key]))
    const csv = '\ufeff' + [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${cellDetail.kind === 'major' ? '重大隐患' : '已推送隐患'}明细_${cellDetail.objectName}_${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <PageShell>
      <PageHeader
        title="检查与隐患分析"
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

      {/* 全局筛选栏：数据时间 / 所属部门 / 检查方式 + 右侧查询·重置 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, color: '#6B7280' }}>数据时间:</span>
        <select
          value={draft.timeRange}
          onChange={e => onTimeChange(e.target.value as TimeRange)}
          style={{
            padding: '2px 6px', border: '1px solid #D1D5DB', borderRadius: 4,
            fontSize: 12, color: '#374151', background: 'white', outline: 'none', cursor: 'pointer',
          }}
        >
          {TIME_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {draft.timeRange === 'custom' && (
          <>
            <input
              type="date"
              value={draft.dateFrom}
              onChange={e => setDraft(d => ({ ...d, dateFrom: e.target.value }))}
              style={{
                padding: '2px 6px', border: '1px solid #D1D5DB', borderRadius: 4,
                fontSize: 12, color: '#374151', background: 'white', outline: 'none',
              }}
            />
            <span style={{ fontSize: 12, color: '#9CA3AF' }}>~</span>
            <input
              type="date"
              value={draft.dateTo}
              onChange={e => setDraft(d => ({ ...d, dateTo: e.target.value }))}
              style={{
                padding: '2px 6px', border: '1px solid #D1D5DB', borderRadius: 4,
                fontSize: 12, color: '#374151', background: 'white', outline: 'none',
              }}
            />
          </>
        )}
        <span style={{ fontSize: 12, color: '#6B7280', marginLeft: 4 }}>
          当前范围：{applied.dateFrom} ~ {applied.dateTo}
        </span>
        <span style={{ fontSize: 12, color: '#6B7280', marginLeft: 12 }}>所属部门:</span>
        <select
          value={draft.dept}
          onChange={e => setDraft(d => ({ ...d, dept: e.target.value }))}
          style={{
            padding: '2px 6px', border: '1px solid #D1D5DB', borderRadius: 4,
            fontSize: 12, color: '#374151', background: 'white', outline: 'none', cursor: 'pointer',
          }}
        >
          {['全部', ...DEPTS].map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <span style={{ fontSize: 12, color: '#6B7280', marginLeft: 12 }}>检查方式:</span>
        <select
          value={draft.method}
          onChange={e => setDraft(d => ({ ...d, method: e.target.value }))}
          style={{
            padding: '2px 6px', border: '1px solid #D1D5DB', borderRadius: 4,
            fontSize: 12, color: '#374151', background: 'white', outline: 'none', cursor: 'pointer',
          }}
        >
          {METHOD_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <span style={{ fontSize: 12, color: '#6B7280', marginLeft: 12 }}>隐患等级:</span>
        <select
          value={draft.hazardLevel}
          onChange={e => setDraft(d => ({ ...d, hazardLevel: e.target.value }))}
          style={{
            padding: '2px 6px', border: '1px solid #D1D5DB', borderRadius: 4,
            fontSize: 12, color: '#374151', background: 'white', outline: 'none', cursor: 'pointer',
          }}
        >
          {HAZARD_LEVEL_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <span style={{ fontSize: 12, color: '#6B7280', marginLeft: 12 }}>风险等级:</span>
        <select
          value={draft.riskLevel}
          onChange={e => setDraft(d => ({ ...d, riskLevel: e.target.value }))}
          style={{
            padding: '2px 6px', border: '1px solid #D1D5DB', borderRadius: 4,
            fontSize: 12, color: '#374151', background: 'white', outline: 'none', cursor: 'pointer',
          }}
        >
          {RISK_LEVEL_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {/* 查询 / 重置：置于所有筛选条件最右侧 */}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={onQuery}
            style={{
              padding: '3px 14px', borderRadius: 4, border: '1px solid #2563EB',
              background: '#2563EB', color: 'white', fontSize: 12, fontWeight: 500, cursor: 'pointer',
            }}
          >
            查询
          </button>
          <button
            onClick={onReset}
            style={{
              padding: '3px 14px', borderRadius: 4, border: '1px solid #D1D5DB',
              background: 'white', color: '#374151', fontSize: 12, cursor: 'pointer',
            }}
          >
            重置
          </button>
        </div>
      </div>

      {/* 隐患数量趋势（迁移自趋势分析 tab；受全局隐患等级筛选驱动） */}
      <HazardTrendChart levelFilter={hazardLevelFilter} />

      {/* 模块一：检查方式统计表 */}
      <SectionBlock
        title="检查方式统计表"
        actions={
          <button
            style={exportButtonStyle}
            onClick={() => {
              // 导出时子项名前加「└ 」体现层级（合计已为去重后的口径）
              const exportRows = methodRows.map(r => (r.indent ? { ...r, 统计对象: `└ ${r.统计对象}` } : r))
              exportToCSV(exportRows, EXPORT_COLUMNS('检查方式'), '检查方式统计表')
            }}
          >
            导出
          </button>
        }
      >
        <StatTable rows={methodRows} firstColLabel="检查方式" onCellDetail={openCellDetail} />
      </SectionBlock>

      {/* 模块二：检查人员统计表 */}
      <SectionBlock
        title="检查人员统计表"
        actions={
          <button
            style={exportButtonStyle}
            onClick={() => exportToCSV(personRows, EXPORT_COLUMNS('检查人员', true), '检查人员统计表')}
          >
            导出
          </button>
        }
      >
        <StatTable rows={personRows} firstColLabel="检查人员" showDept pageSize={10} onCellDetail={openCellDetail} />
      </SectionBlock>

      {/* 底部说明 */}
      <div style={{ marginTop: 12, fontSize: 12, color: '#9CA3AF' }}>
        说明：检查户数按统计周期去重；整改率 = 已整改隐患 ÷ 发现隐患。检查方式筛选同时作用于两个统计表（AI巡查含手机看 / AR眼镜看二级子项）。
      </div>

      {/* 标签隐患分析统计表（非实时数据，隔日更新）：从平台底数总览迁入 */}
      <TagHazardAnalysis />

      {/* 单元格明细弹窗（重大隐患 / 已推送隐患） */}
      {cellDetail && (
        <CellDetailModal
          title={`${cellDetail.kind === 'major' ? '重大隐患' : '已推送隐患'}明细 - ${cellDetail.objectName}`}
          rows={cellDetailPaged}
          total={cellDetailRows.length}
          sortKey={cellDetailSortKey}
          sortDir={cellDetailSortDir}
          onToggleSort={toggleCellDetailSort}
          page={cellDetailPage}
          pages={cellDetailPages}
          onPage={setCellDetailPage}
          onClose={() => setCellDetail(null)}
          onExport={exportCellDetails}
          accent={cellDetail.kind === 'major' ? '#DC2626' : '#4F46E5'}
        />
      )}

      {/* ─── 检查及隐患数据 - 修改记录弹窗 ──────────────────────── */}
      {showChangelog && (
        <div
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 9999,
          }}
          onClick={() => { setShowChangelog(false); setEditingId(null) }}
        >
          <div
            style={{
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
                          onClick={() => {
                            if (item.editing) {
                              setChangeLogItems(prev => {
                                const updated = prev.filter(i => i.id !== item.id)
                                localStorage.setItem('checkHazard_changeLogItems', JSON.stringify(updated))
                                return updated
                              })
                            }
                            setEditingId(null)
                          }}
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
    </PageShell>
  )
}

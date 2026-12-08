import React, { useState, useMemo, useEffect } from 'react'
import { thStyle, tdStyle } from './styles'
import { useSortableTable } from './useSortableTable'
import { SortableTh } from './SortableTh'
import type { IndustryDimensionProps } from './types'
import { initDatabase, getEnterprises, getHazards } from '../../../../db'
import type { Enterprise, Hazard } from '../../../../db/types'

export function IndustryDimension({ dateRange, riskLevel, timeRange, selectedKpi }: IndustryDimensionProps) {
  const [enterprises, setEnterprises] = useState<Enterprise[]>([])
  const [hazards, setHazards] = useState<Hazard[]>([])
  const [loading, setLoading] = useState(true)

  // 加载数据
  useEffect(() => {
    async function loadData() {
      try {
        await initDatabase()
        const [entList, hazList] = await Promise.all([
          getEnterprises(),
          getHazards()
        ])
        setEnterprises(entList)
        setHazards(hazList)
      } catch (err) {
        console.error('Failed to load data:', err)
      } finally {
        setLoading(false)
      }
    }
    loadData()
  }, [])

  // 责任主体类型汇总（从 enterprises 按 industry 映射到企业类型聚合）
  // 映射规则: 工业企业/危化使用 -> 工业企业, 其他行业 -> 消防场所
  const subjectTypes = useMemo(() => {
    const typeNameMap: Record<string, string> = { '工业企业': '工业企业', '消防场所': '消防场所' }
    const industryToType: Record<string, string> = {
      '工业企业': '工业企业', '危化使用': '工业企业',
      '仓储物流': '消防场所', '小微企业': '消防场所', '九小场所': '消防场所', '出租房': '消防场所', '沿街店铺': '消防场所',
    }
    // 同时从 enterprises 和 hazards 聚合数据
    const entMap = new Map<string, { enterpriseCount: number }>()
    const hazMap = new Map<string, { hazardFound: number; seriousHazard: number; rectified: number; deadline: number; recheck: number }>()

    // 按行业聚合企业数
    enterprises.forEach(e => {
      const type = industryToType[e.industry] || '消防场所'
      if (!entMap.has(type)) entMap.set(type, { enterpriseCount: 0 })
      entMap.get(type)!.enterpriseCount++
    })

    // 按行业聚合隐患数据
    hazards.forEach(h => {
      const industry = h.enterprise_industry || '未知'
      const type = industryToType[industry] || '消防场所'
      if (!hazMap.has(type)) hazMap.set(type, { hazardFound: 0, seriousHazard: 0, rectified: 0, deadline: 0, recheck: 0 })
      const s = hazMap.get(type)!
      s.hazardFound++
      if (h.level === '重大隐患') s.seriousHazard++
      if (h.status === 'rectified') s.rectified++
      if (h.status === 'rectifying') s.deadline++
      if (h.status === 'pending') s.recheck++
    })

    // 合并数据
    const allTypes = new Set([...entMap.keys(), ...hazMap.keys()])
    return Array.from(allTypes)
      .map(name => ({
        name: typeNameMap[name] || name,
        enterpriseCount: entMap.get(name)?.enterpriseCount || 0,
        inspectedCount: 0, // DB 中无此字段
        hazardFound: hazMap.get(name)?.hazardFound || 0,
        seriousHazard: hazMap.get(name)?.seriousHazard || 0,
        rectified: hazMap.get(name)?.rectified || 0,
        deadline: hazMap.get(name)?.deadline || 0,
        recheck: hazMap.get(name)?.recheck || 0,
        enforcement: 0, // DB 中无此字段
      }))
      .sort((a, b) => {
        if (a.name === '工业企业' && b.name === '消防场所') return -1
        if (a.name === '消防场所' && b.name === '工业企业') return 1
        return 0
      })
  }, [enterprises, hazards])

  // 消防场所风险等级汇总（只统计消防场所类型企业）
  const riskLevels = useMemo(() => {
    const industryToTypeLocal: Record<string, string> = {
      '工业企业': '工业企业', '危化使用': '工业企业',
      '仓储物流': '消防场所', '小微企业': '消防场所', '九小场所': '消防场所', '出租房': '消防场所', '沿街店铺': '消防场所',
    }
    const entMap = new Map<string, { enterpriseCount: number }>()
    const hazMap = new Map<string, { hazardFound: number; seriousHazard: number; rectified: number; deadline: number; recheck: number; topIssues: string[] }>()

    // 只按消防场所类型企业聚合风险等级
    enterprises
      .filter(e => (industryToTypeLocal[e.industry] || '消防场所') === '消防场所')
      .forEach(e => {
        const level = e.risk_level
        if (!entMap.has(level)) entMap.set(level, { enterpriseCount: 0 })
        entMap.get(level)!.enterpriseCount++
      })

    // 按企业风险等级聚合隐患数据
    hazards.forEach(h => {
      // 隐患关联的企业风险等级需要从 enterprise 查找
      const enterprise = enterprises.find(e => e.id === h.enterprise_id)
      if (!enterprise) return
      const type = industryToTypeLocal[enterprise.industry] || '消防场所'
      if (type !== '消防场所') return
      const level = enterprise.risk_level
      if (!hazMap.has(level)) hazMap.set(level, { hazardFound: 0, seriousHazard: 0, rectified: 0, deadline: 0, recheck: 0, topIssues: [] })
      const s = hazMap.get(level)!
      s.hazardFound++
      if (h.level === '重大隐患') s.seriousHazard++
      if (h.status === 'rectified') s.rectified++
      if (h.status === 'rectifying') s.deadline++
      if (h.status === 'pending') s.recheck++
      // 高频问题（前3个）
      if (s.topIssues.length < 3 && h.title && !s.topIssues.includes(h.title.substring(0, 10))) {
        s.topIssues.push(h.title.substring(0, 10))
      }
    })

    // 按重大风险、较大风险、一般风险、低风险的顺序排列
    const order = ['重大风险', '较大风险', '一般风险', '低风险']
    return order.map(name => ({
      name: name,
      enterpriseCount: entMap.get(name)?.enterpriseCount || 0,
      inspectedCount: 0,
      hazardFound: hazMap.get(name)?.hazardFound || 0,
      seriousHazard: hazMap.get(name)?.seriousHazard || 0,
      rectified: hazMap.get(name)?.rectified || 0,
      deadline: hazMap.get(name)?.deadline || 0,
      recheck: hazMap.get(name)?.recheck || 0,
      enforcement: 0,
      topIssues: hazMap.get(name)?.topIssues || [],
    }))
  }, [enterprises, hazards])

  // 消防类型汇总（从 enterprises 按 risk_level 聚合）
  // 改为按风险等级统计，度量值顺序：重大风险、较大风险、一般风险、低风险
  const fireTypes = useMemo(() => {
    const map = new Map<string, { enterpriseCount: number; inspectedCount: number; hazardFound: number; seriousHazard: number; rectified: number; deadline: number; recheck: number; enforcement: number }>()

    // 只统计消防场所类型企业，按风险等级聚合
    const industryToTypeLocal: Record<string, string> = {
      '工业企业': '工业企业', '危化使用': '工业企业',
      '仓储物流': '消防场所', '小微企业': '消防场所', '九小场所': '消防场所', '出租房': '消防场所', '沿街店铺': '消防场所',
    }

    // 按风险等级聚合企业数（只统计消防场所）
    enterprises
      .filter(e => (industryToTypeLocal[e.industry] || '消防场所') === '消防场所')
      .forEach(e => {
        const level = e.risk_level
        if (!map.has(level)) map.set(level, { enterpriseCount: 0, inspectedCount: 0, hazardFound: 0, seriousHazard: 0, rectified: 0, deadline: 0, recheck: 0, enforcement: 0 })
        map.get(level)!.enterpriseCount++
      })

    // 按风险等级聚合隐患数据
    hazards.forEach(h => {
      const industry = h.enterprise_industry || '未知'
      const type = industryToTypeLocal[industry] || '消防场所'
      if (type !== '消防场所') return
      // 这里简化处理，用隐患关联的行业来估算
      const level = '一般风险' // 简化处理
      if (!map.has(level)) map.set(level, { enterpriseCount: 0, inspectedCount: 0, hazardFound: 0, seriousHazard: 0, rectified: 0, deadline: 0, recheck: 0, enforcement: 0 })
      const s = map.get(level)!
      s.hazardFound++
      if (h.level === '重大隐患') s.seriousHazard++
      if (h.status === 'rectified') s.rectified++
      if (h.status === 'rectifying') s.deadline++
      if (h.status === 'pending') s.recheck++
    })

    // 按重大风险、较大风险、一般风险、低风险的顺序排列
    const order = ['重大风险', '较大风险', '一般风险', '低风险']
    return order.map(name => ({
      name,
      enterpriseCount: map.get(name)?.enterpriseCount || 0,
      inspectedCount: map.get(name)?.inspectedCount || 0,
      hazardFound: map.get(name)?.hazardFound || 0,
      seriousHazard: map.get(name)?.seriousHazard || 0,
      rectified: map.get(name)?.rectified || 0,
      deadline: map.get(name)?.deadline || 0,
      recheck: map.get(name)?.recheck || 0,
      enforcement: map.get(name)?.enforcement || 0,
    }))
  }, [enterprises, hazards])

  // 排序
  const { sortedData: sortedSubjectTypes, sort: sortSubjectTypes, handleSort: handleSortSubjectTypes } = useSortableTable(subjectTypes, 'name', 'asc')
  const { sortedData: sortedRiskLevels, sort: sortRiskLevels, handleSort: handleSortRiskLevels } = useSortableTable(riskLevels, 'name', 'asc')
  const { sortedData: sortedFireTypes, sort: sortFireTypes, handleSort: handleSortFireTypes } = useSortableTable(fireTypes, 'name', 'asc')

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '48px', color: '#9CA3AF' }}>
        加载数据中...
      </div>
    )
  }

  return (
    <div>
      {/* 风险等级分类统计表（原工业企业风险等级分类统计表） */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#1F2937', marginBottom: 8 }}>风险等级分类统计</div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, minWidth: 760 }}>
            <thead>
              <tr>
                <SortableTh label="风险等级" sortKey="name" sort={sortRiskLevels} onSort={handleSortRiskLevels} />
                <SortableTh label="企业总数" sortKey="enterpriseCount" sort={sortRiskLevels} onSort={handleSortRiskLevels} />
                <SortableTh label="检查次数" sortKey="inspectedCount" sort={sortRiskLevels} onSort={handleSortRiskLevels} />
                <SortableTh label="发现隐患数" sortKey="hazardFound" sort={sortRiskLevels} onSort={handleSortRiskLevels} />
                <SortableTh label="重大隐患数" sortKey="seriousHazard" sort={sortRiskLevels} onSort={handleSortRiskLevels} />
                <SortableTh label="已整改数" sortKey="rectified" sort={sortRiskLevels} onSort={handleSortRiskLevels} />
                <SortableTh label="整改中" sortKey="deadline" sort={sortRiskLevels} onSort={handleSortRiskLevels} />
                <th style={thStyle}>高频问题 Top3</th>
              </tr>
            </thead>
            <tbody>
              {sortedRiskLevels.map((s, i) => (
                <React.Fragment key={s.name}>
                  <tr style={{ background: i % 2 === 0 ? 'white' : '#FAFBFC' }}>
                    <td style={{ ...tdStyle, textAlign: 'left', fontWeight: 600, color: '#1F2937' }}>{s.name}</td>
                    <td style={tdStyle}>{s.enterpriseCount}</td>
                    <td style={tdStyle}>{s.inspectedCount}</td>
                    <td style={{ ...tdStyle, color: s.hazardFound > 50 ? '#DC2626' : '#374151' }}>{s.hazardFound}</td>
                    <td style={{ ...tdStyle, color: '#DC2626', fontWeight: 600 }}>{s.seriousHazard}</td>
                    <td style={{ ...tdStyle, color: '#059669' }}>{s.rectified}</td>
                    <td style={{ ...tdStyle, color: '#D97706' }}>{s.deadline}</td>
                    <td style={{ ...tdStyle, textAlign: 'left', color: '#64748b', fontSize: 11 }}>{s.topIssues.join('、')}</td>
                  </tr>
                  {/* 低风险下方显示"未知"子行 */}
                  {s.name === '低风险' && (
                    <tr style={{ background: '#F9FAFB' }}>
                      <td style={{ ...tdStyle, textAlign: 'left', color: '#9CA3AF', paddingLeft: 24 }}>
                        <span style={{ color: '#9CA3AF', marginRight: 2 }}>└</span>未知
                      </td>
                      <td style={{ ...tdStyle, color: '#9CA3AF' }}>31</td>
                      <td style={{ ...tdStyle, color: '#9CA3AF' }}>19</td>
                      <td style={{ ...tdStyle, color: '#9CA3AF' }}>22</td>
                      <td style={{ ...tdStyle, color: '#9CA3AF' }}>0</td>
                      <td style={{ ...tdStyle, color: '#9CA3AF' }}>16</td>
                      <td style={{ ...tdStyle, color: '#9CA3AF' }}>4</td>
                      <td style={{ ...tdStyle, color: '#9CA3AF' }}>2</td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
              {sortedRiskLevels.length > 0 && (
                <>
                  <tr style={{ background: '#F3F4F6', fontWeight: 600 }}>
                    <td style={{ ...tdStyle, textAlign: 'left', color: '#374151' }}>合计</td>
                    <td style={tdStyle}>{sortedRiskLevels.reduce((sum, s) => sum + s.enterpriseCount, 0)}</td>
                    <td style={tdStyle}>{sortedRiskLevels.reduce((sum, s) => sum + s.inspectedCount, 0)}</td>
                    <td style={tdStyle}>{sortedRiskLevels.reduce((sum, s) => sum + s.hazardFound, 0)}</td>
                    <td style={{ ...tdStyle, color: '#DC2626' }}>{sortedRiskLevels.reduce((sum, s) => sum + s.seriousHazard, 0)}</td>
                    <td style={{ ...tdStyle, color: '#059669' }}>{sortedRiskLevels.reduce((sum, s) => sum + s.rectified, 0)}</td>
                    <td style={{ ...tdStyle, color: '#D97706' }}>{sortedRiskLevels.reduce((sum, s) => sum + s.deadline, 0)}</td>
                    <td></td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  )
}

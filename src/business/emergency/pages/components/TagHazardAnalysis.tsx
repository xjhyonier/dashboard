import { useState, useMemo, useEffect } from 'react'
import { thStyle, tdStyle, inputStyle } from './styles'
import { useSortableTable } from './useSortableTable'
import { SortableTh } from './SortableTh'
import { initDatabase, getHazards } from '../../../../db'
import type { Hazard } from '../../../../db/types'

export function TagHazardAnalysis() {
  const [hazards, setHazards] = useState<Hazard[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [tagModalOpen, setTagModalOpen] = useState(false)
  const [tagSearch, setTagSearch] = useState('')
  const [expandedCategories, setExpandedCategories] = useState<string[]>([])

  useEffect(() => {
    async function loadData() {
      try {
        await initDatabase()
        const hazList = await getHazards()
        setHazards(hazList)
      } catch (err) {
        console.error('Failed to load hazards:', err)
      } finally {
        setLoading(false)
      }
    }
    loadData()
  }, [])

  // 标签库（固定数据，格式：一级：二级标签）
  const tagGroups = useMemo(() => {
    return [
      {
        category: '风险等级',
        tags: ['重大风险', '较大风险', '一般风险', '低风险'],
      },
      {
        category: '消防类型',
        tags: ['消防重点单位', '九小场所', '一般单位'],
      },
      {
        category: '责任主体类型',
        tags: ['生产企业', '消防场所'],
      },
      {
        category: '企业行业类别',
        tags: ['矿山企业', '冶金行业', '有色行业', '建材行业', '机械行业', '轻工行业', '纺织行业', '烟草行业', '商贸行业', '加油站', '医药化工', '其他'],
      },
      {
        category: '涉危属性',
        tags: [
          '重点监管危险化工工艺', '重点监管危险化学品', '重大危险源', '剧毒危险化学品',
          '易制爆危险化学品', '特种设备', '有限空间作业场所', '涉爆粉尘作业场所',
          '喷涂作业场所', '涉氨制冷企业', '船舶修造企业', '金属冶炼企业',
          '一厂多租(房东)', '锂电池', '电镀', '危险化学品使用',
          '特别管控危险化学品', '高毒危险化学品', '易制毒危险化学品',
          '各类监控化学品', '其他危险化学品', '金属加工', '涉自动化',
          '燃气燃烧', '危化带储存',
        ],
      },
      {
        category: '消防对象类别',
        tags: [
          '商场(市场)，宾馆(饭店)，体育场(馆)、会堂，儿童游乐场所、青少年活动中心',
          '公共娱乐场所',
          '医疗机构、养老院、福利院',
          '中小学校、托儿所、幼儿园',
          '国家机关',
          '广播、电视和邮政、通信枢纽',
          '客运车站、码头、民用机场',
          '公共图书馆、展览馆、公共博物馆、档案馆、宗教活动场所以及具有火灾危险性的文物保护单位',
          '发电厂(站)、储能电站、电网',
          '经营企业',
          '生产、储存、使用易燃易爆危险物品的工厂、仓库，易燃易爆气体和液体的充装站、供应站、调压站',
          '重要的科研单位、高等院校',
          '公共建筑',
          '城市轨道交通、城市隧道、地下观光隧道',
          '住宅小区',
          '九小场所',
          '其他发生火灾可能性较大以及一旦发生火灾可能造成人身重大伤亡或者财产重大损失的单位、场所',
          '其他一般单位',
        ],
      },
    ]
  }, [])

  // 过滤后的标签库（按分组结构过滤）
  const filteredTagGroups = useMemo(() => {
    const kw = tagSearch.trim().toLowerCase()
    return tagGroups.map(g => ({
      category: g.category,
      tags: kw
        ? g.tags.filter(t => `${g.category}：${t}`.toLowerCase().includes(kw))
        : g.tags,
    })).filter(g => g.tags.length > 0)
  }, [tagSearch, tagGroups])

  const toggleTag = (tag: string) => {
    setSelectedTags(prev =>
      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag])
  }

  // 标签隐患分析（从 hazards 聚合）
  const hazardAnalysis = useMemo(() => {
    const map = new Map<string, { hazardCount: number; majorHazardCount: number; rectifiedCount: number; deadlineCount: number; topIssues: string[] }>()
    hazards.forEach(h => {
      const industry = h.enterprise_industry || '未知'
      if (!map.has(industry)) {
        map.set(industry, { hazardCount: 0, majorHazardCount: 0, rectifiedCount: 0, deadlineCount: 0, topIssues: [] })
      }
      const s = map.get(industry)!
      s.hazardCount++
      if (h.level === '重大隐患') s.majorHazardCount++
      if (h.status === 'rectified') s.rectifiedCount++
      if (h.status === 'rectifying') s.deadlineCount++
      // 提取高频问题（前3个）
      if (s.topIssues.length < 3 && h.title && !s.topIssues.includes(h.title.substring(0, 10))) {
        s.topIssues.push(h.title.substring(0, 10))
      }
    })
    return map
  }, [hazards])

  const filtered = useMemo(() => {
    let result = Array.from(hazardAnalysis.entries()).map(([industry, data]) => ({ industry, ...data }))
    if (selectedTags.length > 0) {
      result = result.filter(d =>
        selectedTags.some(tag => {
          const parts = tag.split('：')
          const secondLevel = parts[1] || parts[0]
          return d.industry === secondLevel
        })
      )
    }
    return result
  }, [selectedTags, hazardAnalysis])

  const total = {
    hazardCount: hazards.length,
    majorHazardCount: hazards.filter(h => h.level === '重大隐患').length,
    rectifiedCount: hazards.filter(h => h.status === 'rectified').length,
    deadlineCount: hazards.filter(h => h.status === 'rectifying').length,
  }

  const { sortedData: sortedFiltered, sort: sortFiltered, handleSort: handleSortFiltered } = useSortableTable(filtered, 'hazardCount', 'desc')

  if (loading) {
    return <div style={{ padding: 24, textAlign: 'center', color: '#9CA3AF', fontSize: 12 }}>加载中...</div>
  }

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: '#1F2937', marginBottom: 8 }}>标签隐患分析统计表（非实时数据，隔日更新）</div>
      {/* 标签选择器入口 */}
      <div style={{ marginBottom: 8 }}>
        <button
          onClick={() => setTagModalOpen(true)}
          style={{
            padding: '4px 12px',
            border: '1px dashed #D1D5DB',
            borderRadius: 4,
            background: 'white',
            color: '#6B7280',
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          + 编辑标签 {selectedTags.length > 0 && `(${selectedTags.length}个已选)`}
        </button>
      </div>

      {/* 标签选择浮层 */}
      {tagModalOpen && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
          onClick={() => { setTagModalOpen(false); setTagSearch('') }}
        >
          <div
            style={{
              background: 'white',
              borderRadius: 8,
              padding: 24,
              width: 480,
              maxHeight: '70vh',
              display: 'flex',
              flexDirection: 'column',
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1F2937' }}>选择标签</div>
              <button
                onClick={() => { setTagModalOpen(false); setTagSearch('') }}
                style={{
                  padding: '4px 8px',
                  border: 'none',
                  background: 'transparent',
                  color: '#9CA3AF',
                  fontSize: 18,
                  cursor: 'pointer',
                }}
              >
                ×
              </button>
            </div>
            <div style={{ marginBottom: 12 }}>
              <input
                type="text"
                placeholder="搜索标签..."
                value={tagSearch}
                onChange={e => setTagSearch(e.target.value)}
                style={{ ...inputStyle, width: '100%' }}
              />
            </div>
            <div style={{ flex: 1, overflowY: 'auto', marginBottom: 16 }}>
              {filteredTagGroups.map(group => {
                const isExpanded = expandedCategories.includes(group.category)
                return (
                  <div key={group.category} style={{ marginBottom: 8 }}>
                    <div
                      onClick={() => {
                        setExpandedCategories(prev =>
                          prev.includes(group.category)
                            ? prev.filter(c => c !== group.category)
                            : [...prev, group.category]
                        )
                      }}
                      style={{
                        fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 8,
                        paddingBottom: 4, borderBottom: '1px solid #F3F4F6',
                        cursor: 'pointer', userSelect: 'none',
                        display: 'flex', alignItems: 'center', gap: 6,
                      }}
                    >
                      <span style={{ fontSize: 10, color: '#9CA3AF', width: 12, display: 'inline-block' }}>
                        {isExpanded ? '▼' : '▶'}
                      </span>
                      {group.category}
                      <span style={{ fontSize: 11, color: '#9CA3AF', fontWeight: 400 }}>({group.tags.length})</span>
                    </div>
                    {isExpanded && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingLeft: 18 }}>
                        {group.tags.map(tag => {
                          const fullTag = `${group.category}：${tag}`
                          const isSelected = selectedTags.includes(fullTag)
                          return (
                            <span
                              key={fullTag}
                              onClick={() => toggleTag(fullTag)}
                              style={{
                                padding: '4px 12px',
                                borderRadius: 16,
                                border: '1px solid',
                                borderColor: isSelected ? '#4F46E5' : '#D1D5DB',
                                background: isSelected ? '#EEF2FF' : 'white',
                                color: isSelected ? '#4F46E5' : '#6B7280',
                                fontSize: 13,
                                cursor: 'pointer',
                                userSelect: 'none',
                              }}
                            >
                              {tag}
                            </span>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
              {filteredTagGroups.length === 0 && (
                <div style={{ color: '#9CA3AF', fontSize: 13, padding: '20px 0', textAlign: 'center', width: '100%' }}>未找到匹配的标签</div>
              )}
            </div>
            {selectedTags.length > 0 && (
              <div style={{ marginBottom: 12, padding: '8px 12px', background: '#F9FAFB', borderRadius: 4 }}>
                <div style={{ fontSize: 11, color: '#6B7280', marginBottom: 6 }}>已选标签：</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {selectedTags.map(tag => (
                    <span
                      key={tag}
                      onClick={() => toggleTag(tag)}
                      style={{
                        padding: '2px 8px',
                        borderRadius: 12,
                        background: '#EEF2FF',
                        color: '#4F46E5',
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      {tag} ×
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              <button
                onClick={() => setSelectedTags([])}
                style={{
                  padding: '8px 16px',
                  border: '1px solid #D1D5DB',
                  borderRadius: 4,
                  background: 'white',
                  color: '#DC2626',
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                清空
              </button>
              <button
                onClick={() => { setTagModalOpen(false); setTagSearch('') }}
                style={{
                  padding: '8px 24px',
                  border: 'none',
                  borderRadius: 4,
                  background: '#4F46E5',
                  color: 'white',
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                确定
              </button>
            </div>
          </div>
        </div>
      )}

      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead>
          <tr>
            <th style={thStyle}>#</th>
            <SortableTh label="标签" sortKey="industry" sort={sortFiltered} onSort={handleSortFiltered} />
            <SortableTh label="隐患数" sortKey="hazardCount" sort={sortFiltered} onSort={handleSortFiltered} />
            <SortableTh label="重大隐患" sortKey="majorHazardCount" sort={sortFiltered} onSort={handleSortFiltered} />
            <SortableTh label="已整改" sortKey="rectifiedCount" sort={sortFiltered} onSort={handleSortFiltered} />
            <SortableTh label="整改中" sortKey="deadlineCount" sort={sortFiltered} onSort={handleSortFiltered} />
            <th style={thStyle}>高频问题 Top3</th>
          </tr>
        </thead>
        <tbody>
          {sortedFiltered.length === 0 ? (
            <tr><td colSpan={7} style={{ ...tdStyle, textAlign: 'center', color: '#9CA3AF', padding: '20px' }}>未找到匹配结果</td></tr>
          ) : sortedFiltered.map((d, i) => (
            <tr key={d.industry} style={{ background: i % 2 === 0 ? 'white' : '#FAFBFC' }}>
              <td style={{ ...tdStyle, color: '#374151' }}>{i + 1}</td>
              <td style={{ ...tdStyle, textAlign: 'left', fontWeight: 500, color: '#1F2937' }}>{d.industry}</td>
              <td style={{ ...tdStyle, fontWeight: 600, color: '#374151' }}>{d.hazardCount}</td>
              <td style={{ ...tdStyle, fontWeight: 600, color: '#DC2626' }}>{d.majorHazardCount}</td>
              <td style={{ ...tdStyle, fontWeight: 600, color: '#374151' }}>{d.rectifiedCount}</td>
              <td style={{ ...tdStyle, fontWeight: 600, color: '#374151' }}>{d.deadlineCount}</td>
              <td style={{ ...tdStyle, textAlign: 'left', color: '#64748b', fontSize: 11 }}>{d.topIssues.join('、')}</td>
            </tr>
          ))}
          {sortedFiltered.length > 0 && (
            <tr style={{ background: '#F3F4F6', fontWeight: 600 }}>
              <td colSpan={2} style={{ ...tdStyle, textAlign: 'left', color: '#374151' }}>合计</td>
              <td style={{ ...tdStyle, color: '#374151' }}>{total.hazardCount}</td>
              <td style={{ ...tdStyle, color: '#DC2626' }}>{total.majorHazardCount}</td>
              <td style={{ ...tdStyle, color: '#374151' }}>{total.rectifiedCount}</td>
              <td style={{ ...tdStyle, color: '#374151' }}>{total.deadlineCount}</td>
              <td></td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

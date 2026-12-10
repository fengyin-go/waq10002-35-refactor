import type { ModuleMeta } from './types'
import * as segment from '@/domain/segment'
import * as patrol from '@/domain/patrol'
import * as finding from '@/domain/finding'
import * as leak from '@/domain/leak'
import * as pressure from '@/domain/pressure'
import * as corrosion from '@/domain/corrosion'
import * as repair from '@/domain/repair'
import * as cathodic from '@/domain/cathodic'
import * as valve from '@/domain/valve'
import * as marker from '@/domain/marker'
import * as crossing from '@/domain/crossing'
import * as rightofway from '@/domain/rightofway'
import * as coating from '@/domain/coating'
import * as pigging from '@/domain/pigging'
import * as drill from '@/domain/drill'
import * as permit from '@/domain/permit'
import * as contractor from '@/domain/contractor'
import * as turnover from '@/domain/turnover'

type DomainModule = {
  MODULE: string
  ENTITY: string
  NAME: string
  FIELDS: string[]
  STATUS_ORDER: string[]
  ACTION_RULES: Record<string, string>
}

type ModuleSeed = {
  key: string
  name: string
  entity: string
  desc: string
  domain: DomainModule
  hold?: ModuleMeta['hold']
}

// 字段、状态、动作与状态目标统一来自各 domain 模块，这里只保留差异化的描述与 hold 规则。
const DEFINITIONS: ModuleSeed[] = [
  { key: 'segment', name: '管线区段', entity: '管线区段', desc: '管线区段由负责人核对区段编号与起点桩号后，执行确认记录。', domain: segment },
  { key: 'patrol', name: '巡检路线', entity: '巡检路线', desc: '巡检路线由负责人核对路线名称与覆盖区段后，执行确认记录。', domain: patrol },
  {
    key: 'finding', name: '隐患记录', entity: '隐患记录',
    desc: '隐患记录由负责人核对隐患类型与发现时刻后，执行上报隐患。',
    domain: finding,
    hold: { source: 'segment', match_field: '所在桩号', action: '上报隐患', source_status: '已确认', message: '所在管线区段尚未确认，无法上报隐患' },
  },
  { key: 'leak', name: '泄漏检测', entity: '泄漏检测', desc: '泄漏检测由负责人核对检测方式与浓度读数后，执行确认记录。', domain: leak },
  { key: 'pressure', name: '压力记录', entity: '压力记录', desc: '压力记录由负责人核对压力数值与记录桩号后，执行确认记录。', domain: pressure },
  { key: 'corrosion', name: '腐蚀评估', entity: '腐蚀评估', desc: '腐蚀评估由负责人核对评估位置与腐蚀等级后，执行确认记录。', domain: corrosion },
  {
    key: 'repair', name: '维修登记', entity: '维修登记',
    desc: '维修登记由负责人核对维修编号与维修内容后，执行下达维修。',
    domain: repair,
    hold: { source: 'finding', match_field: '维修内容', action: '下达维修', source_status: '已确认', message: '对应隐患尚未确认，无法下达维修' },
  },
  { key: 'cathodic', name: '阴极保护', entity: '阴极保护', desc: '阴极保护由负责人核对保护点位与电位读数后，执行确认记录。', domain: cathodic },
  { key: 'valve', name: '阀门台账', entity: '阀门台账', desc: '阀门台账由负责人核对阀门编号与开关状态后，执行确认记录。', domain: valve },
  { key: 'marker', name: '标志桩', entity: '标志桩', desc: '标志桩由负责人核对桩号名称与桩体类型后，执行确认记录。', domain: marker },
  { key: 'crossing', name: '穿越记录', entity: '穿越记录', desc: '穿越记录由负责人核对穿越类型与穿越位置后，执行确认记录。', domain: crossing },
  { key: 'rightofway', name: '廊道巡查', entity: '廊道巡查', desc: '廊道巡查由负责人核对巡查段落与侵占类型后，执行上报侵占。', domain: rightofway },
  { key: 'coating', name: '涂层检测', entity: '涂层检测', desc: '涂层检测由负责人核对检测段落与涂层类型后，执行确认记录。', domain: coating },
  { key: 'pigging', name: '清管记录', entity: '清管记录', desc: '清管记录由负责人核对清管器编号与收发站名称后，执行确认记录。', domain: pigging },
  { key: 'drill', name: '应急演练', entity: '应急演练', desc: '应急演练由负责人核对演练主题与参与班组后，执行确认记录。', domain: drill },
  { key: 'permit', name: '作业许可', entity: '作业许可', desc: '作业许可由负责人核对许可编号与作业内容后，执行确认记录。', domain: permit },
  { key: 'contractor', name: '承包商日志', entity: '承包商日志', desc: '承包商日志由负责人核对承包商名称与工作内容后，执行确认记录。', domain: contractor },
  { key: 'turnover', name: '班组交接', entity: '班组交接', desc: '接班员核对交接窗口与压力对账后办理交接，确认后生成交接回执。', domain: turnover },
]

function buildMeta(def: ModuleSeed): ModuleMeta {
  return {
    key: def.key,
    name: def.name,
    entity: def.entity,
    desc: def.desc,
    fields: def.domain.FIELDS,
    statuses: def.domain.STATUS_ORDER,
    actions: Object.keys(def.domain.ACTION_RULES),
    hold: def.hold ?? null,
    actionTargets: { ...def.domain.ACTION_RULES },
    metrics: [`${def.name}总数`, `待确认${def.name}`, `已确认${def.name}`],
  }
}

// 工作台从此处读取各模块的字段、状态和可执行操作。
export const MODULES: ModuleMeta[] = DEFINITIONS.map(buildMeta)

export const MODULE_BY_KEY: Map<string, ModuleMeta> = new Map(
  MODULES.map((item) => [item.key, item]),
)

export function moduleMeta(key: string): ModuleMeta {
  const meta = MODULE_BY_KEY.get(key)
  if (!meta) throw new Error(`没有登记名为 ${key} 的业务模块`)
  return meta
}

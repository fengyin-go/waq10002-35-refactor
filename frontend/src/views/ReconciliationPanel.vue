<template>
  <section class="recon-panel" data-testid="reconciliation-panel">
    <header class="recon-head">
      <div>
        <h4>压力记录对账 · {{ turnoverCode }}</h4>
        <p class="page-desc">按压力原记录核对编号、记录时刻、数值和原班次，口径与压力台账当班报表一致。</p>
      </div>
      <button class="btn ghost" type="button" data-testid="recon-close" @click="emit('close')">收起对账</button>
    </header>

    <p v-if="message" class="error-text" data-testid="recon-message">{{ message }}</p>

    <h5 class="recon-subtitle">当班报表（{{ shift }} · {{ station }}）</h5>
    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>登记编号</th><th>记录时刻</th><th>压力数值</th><th>记录桩号</th><th>原班次</th><th>确认状态</th><th>回执去向</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="line in onDuty" :key="line.pressureId" :data-testid="`onduty-line-${line.pressureId}`">
            <td>{{ line.code }}</td>
            <td>{{ line.timeText }}</td>
            <td>{{ line.value }}</td>
            <td>{{ line.station }}</td>
            <td>{{ line.ownerCode }}（{{ line.ownerShift }}）</td>
            <td>{{ line.confirmed ? '已确认' : line.status }}</td>
            <td>{{ line.receipted ? `已签收：${line.receiptTurnoverCode}` : '未签收' }}</td>
          </tr>
          <tr v-if="!onDuty.length">
            <td colspan="7" class="empty-state">该交接窗口内暂无压力原记录</td>
          </tr>
        </tbody>
      </table>
    </div>

    <h5 class="recon-subtitle">迟到对账（原班次已交接、尚未进回执的已确认读数）</h5>
    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>登记编号</th><th>记录时刻</th><th>压力数值</th><th>原班次</th><th>原回执</th><th>补收去向</th><th>办理</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="line in latePool" :key="line.pressureId" :data-testid="`late-line-${line.pressureId}`">
            <td>{{ line.code }}</td>
            <td>{{ line.timeText }}</td>
            <td>{{ line.value }}</td>
            <td>{{ line.ownerCode }}（{{ line.ownerShift }}）</td>
            <td>{{ line.originReceiptCode || '原回执未生成' }}</td>
            <td>{{ line.nextReceiptCode || (line.nextTurnoverId === null ? '无后续班次' : '后续班次待确认') }}</td>
            <td class="row-actions">
              <button
                class="link"
                type="button"
                :data-testid="`late-origin-${line.pressureId}`"
                :disabled="!line.originReceiptCode"
                :title="line.originReceiptCode ? `补签到 ${line.ownerCode}` : '原班次交接尚未办成'"
                @click="signOrigin(line)"
              >
                原班次补签
              </button>
              <button
                class="link"
                type="button"
                :data-testid="`late-next-${line.pressureId}`"
                :disabled="line.nextTurnoverId === null || !line.nextReceiptCode"
                :title="line.nextTurnoverId === null ? '没有可补收的后续班次' : line.nextReceiptCode ? `随 ${line.nextReceiptCode} 补收` : '后续班次尚未办成'"
                @click="collectNext(line)"
              >
                随下一班补收
              </button>
            </td>
          </tr>
          <tr v-if="!latePool.length">
            <td colspan="7" class="empty-state">没有待办的迟到记录</td>
          </tr>
        </tbody>
      </table>
    </div>

    <article v-if="receipt" class="receipt-card" :data-testid="`receipt-${receipt.turnoverId}`">
      <h5 class="recon-subtitle">
        交接回执 {{ receipt.turnoverCode }}（{{ receipt.shift }}）· 办成于 {{ receipt.confirmedAt }}
      </h5>
      <ul class="receipt-list">
        <li
          v-for="item in receipt.items"
          :key="item.pressureId"
          :data-testid="`receipt-item-${item.pressureId}`"
          :class="{ 'is-late': item.late }"
        >
          {{ item.code }} ｜ {{ item.timeText }} ｜ {{ item.value }} ｜ 原班次 {{ item.ownerCode }}（{{ item.ownerShift }}）
          <em v-if="item.late">迟到补录 · {{ item.addedAt }}</em>
        </li>
      </ul>
    </article>
  </section>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

import {
  getLatePool,
  getOnDutyReport,
  getTurnoverReceipt,
  lateCollectByNext,
  lateSignToOrigin,
} from '@/api/turnover-service'
import { onReceiptsChanged } from '@/api/receipt-events'
import type { TurnoverReceipt } from '@/data/types'
import type { LateLine, OnDutyLine } from '@/domain/turnover-report'

const props = defineProps<{ turnoverId: number }>()
const emit = defineEmits<{ (event: 'close'): void }>()

const onDuty = ref<OnDutyLine[]>([])
const latePool = ref<LateLine[]>([])
const receipt = ref<TurnoverReceipt | undefined>(undefined)
const message = ref('')
const turnoverCode = ref('')
const shift = ref('')
const station = ref('')
let off: (() => void) | undefined

function reload() {
  onDuty.value = getOnDutyReport(props.turnoverId)
  latePool.value = getLatePool()
  receipt.value = getTurnoverReceipt(props.turnoverId)
  const rows = onDuty.value
  if (rows.length) {
    const first = rows[0]
    turnoverCode.value = first.ownerCode
    shift.value = first.ownerShift
    station.value = first.station
  } else if (receipt.value) {
    turnoverCode.value = receipt.value.turnoverCode
    shift.value = receipt.value.shift
    station.value = receipt.value.station
  }
}

function applyResult(result: { ok: boolean; message: string }) {
  message.value = result.message
  if (result.ok) {
    reload()
  }
}

function signOrigin(line: LateLine) {
  applyResult(lateSignToOrigin(line.originTurnoverId, line.pressureId))
}

function collectNext(line: LateLine) {
  if (line.nextTurnoverId === null) {
    message.value = '没有可补收的后续班次'
    return
  }
  applyResult(lateCollectByNext(line.nextTurnoverId, line.pressureId))
}

onMounted(() => {
  reload()
  off = onReceiptsChanged(reload)
})

onUnmounted(() => {
  off?.()
})

defineExpose({ reload })
</script>

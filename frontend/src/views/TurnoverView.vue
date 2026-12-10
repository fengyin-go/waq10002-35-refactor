<template>
  <section class="turnover-page">
    <WorkbenchView ref="workbench" module-key="turnover" />

    <div class="receipt-section">
      <header class="page-head">
        <div>
          <h3>交接回执与压力对账</h3>
          <p class="page-desc">
            交接单待确认期间打开对账不会改变其状态；接班员实际办理后，回执才会写入独立台账。
          </p>
        </div>
      </header>

      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>交接单号</th><th>班次</th><th>区段</th><th>窗口（UTC+08:00）</th><th>状态</th><th>已签收压力记录</th><th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in turnoverRows" :key="String(row.id)" :data-testid="`turnover-card-${row.id}`">
              <td>{{ row['登记编号'] }}</td>
              <td>{{ row['班次'] }}</td>
              <td>{{ row['交接区段'] }}</td>
              <td>{{ row['交接开始'] }} → {{ row['交接结束'] }}</td>
              <td :data-testid="`turnover-status-${row.id}`">{{ row.status }}</td>
              <td :data-testid="`turnover-count-${row.id}`">{{ countOf(Number(row.id)) }}</td>
              <td class="row-actions">
                <button
                  class="link"
                  type="button"
                  :data-testid="`open-recon-${row.id}`"
                  @click="openRecon(Number(row.id))"
                >
                  展开对账
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <ReconciliationPanel
        v-if="activeId !== null"
        :key="activeId"
        :turnover-id="activeId"
        @close="activeId = null"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue'

import WorkbenchView from '@/views/WorkbenchView.vue'
import { listEntries } from '@/api/local-service'
import { getTurnoverReceipts } from '@/api/turnover-service'
import { onReceiptsChanged } from '@/api/receipt-events'
import type { EntryRow, TurnoverReceipt } from '@/data/types'

// 对账专用资源：值班员点开「展开对账」时才下载这一分块。
const ReconciliationPanel = defineAsyncComponent(() => import('@/views/ReconciliationPanel.vue'))

const turnoverRows = ref<EntryRow[]>([])
const receipts = ref<TurnoverReceipt[]>([])
const activeId = ref<number | null>(null)
let off: (() => void) | undefined

const receiptMap = computed(() => {
  const map = new Map<number, TurnoverReceipt>()
  receipts.value.forEach((receipt) => map.set(receipt.turnoverId, receipt))
  return map
})

function reload() {
  turnoverRows.value = listEntries('turnover').items
  receipts.value = getTurnoverReceipts()
}

function countOf(turnoverId: number): number {
  return receiptMap.value.get(turnoverId)?.items.length ?? 0
}

function openRecon(turnoverId: number) {
  activeId.value = turnoverId
}

onMounted(() => {
  reload()
  // 回执变化（含 WorkbenchView 里点确认记录）后同步刷新本页与对账面板。
  off = onReceiptsChanged(reload)
})

onUnmounted(() => {
  off?.()
})
</script>

<template>
  <section class="pressure-page">
    <WorkbenchView module-key="pressure" />

    <div class="receipt-section">
      <header class="page-head">
        <div>
          <h3>当班报表（统一记录口径）</h3>
          <p class="page-desc">
            编号、记录时刻、压力数值和原班次与班组交接对账同源；隔壁站点读数不会出现在本站回执里。
          </p>
        </div>
      </header>
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>登记编号</th><th>记录时刻</th><th>压力数值</th><th>记录桩号</th><th>原班次</th><th>台账状态</th><th>交接回执去向</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="line in report" :key="line.pressureId" :data-testid="`report-line-${line.pressureId}`">
              <td>{{ line.code }}</td>
              <td>{{ line.timeText }}</td>
              <td>{{ line.value }}</td>
              <td>{{ line.station }}</td>
              <td>{{ line.ownerCode ? `${line.ownerCode}（${line.ownerShift}）` : '未排班' }}</td>
              <td :data-testid="`report-status-${line.pressureId}`">{{ line.confirmed ? '已确认' : line.status }}</td>
              <td :data-testid="`report-receipt-${line.pressureId}`">
                {{ line.receipted ? `已签收：${line.receiptTurnoverCode}` : '未签收' }}
              </td>
            </tr>
            <tr v-if="!report.length">
              <td colspan="7" class="empty-state">暂无压力原记录</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

import WorkbenchView from '@/views/WorkbenchView.vue'
import { getPressureReport } from '@/api/turnover-service'
import { onReceiptsChanged } from '@/api/receipt-events'
import type { PressureReportLine } from '@/domain/pressure-report'

const report = ref<PressureReportLine[]>([])
let off: (() => void) | undefined

function reload() {
  report.value = getPressureReport()
}

onMounted(() => {
  reload()
  off = onReceiptsChanged(reload)
})

onUnmounted(() => {
  off?.()
})
</script>

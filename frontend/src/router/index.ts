import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

// 压力记录与班组交接页按需加载：对账专用资源只在值班员打开对应模块/对账时下载。
const PressureView = () => import('@/views/PressureView.vue')
const TurnoverView = () => import('@/views/TurnoverView.vue')

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/pressure', name: 'pressure', component: PressureView },
    { path: '/turnover', name: 'turnover', component: TurnoverView },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router

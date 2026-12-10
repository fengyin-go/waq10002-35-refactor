import { createApp } from 'vue'

import App from './App.vue'
import router from './router'
import { bootstrapData } from './api/local-service'
import './styles/global.css'

// 先完成本地示例数据播种（seed 为按需分块），再挂载工作台。
bootstrapData().then(() => {
  const app = createApp(App)
  app.use(router)
  app.mount('#app')
})

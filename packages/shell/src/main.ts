import { createApp } from 'vue'
import App from './App.vue'
import './style.css'
import { initTheme } from './theme'
import { detectLanes } from './lanes'

initTheme()
void detectLanes()

createApp(App).mount('#app')

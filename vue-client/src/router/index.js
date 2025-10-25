import { createRouter, createWebHistory } from 'vue-router'
import GamePage from '../page/GamePage.vue'
import AdminPage from '../page/AdminPage.vue'

const routes = [
  { path: '/', redirect: '/game' },
  { path: '/game', component: GamePage },
  { path: '/admin', component: AdminPage }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

export default router
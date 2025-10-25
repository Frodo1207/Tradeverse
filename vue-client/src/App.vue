<template>
  <div id="app">
    <!-- 顶部导航栏 -->
    <div class="nav-bar">
      <div class="nav-left">
        <h1>🎮 多人游戏客户端</h1>
        <div class="nav-buttons">
          <router-link to="/game" class="nav-btn" :class="{ active: $route.path === '/game' }">游戏</router-link>
          <router-link to="/admin" class="nav-btn" :class="{ active: $route.path === '/admin' }">管理后台</router-link>
        </div>
      </div>
    </div>

    <!-- 页面路由视图 -->
    <router-view />
  </div>
</template>

<script>
export default {
  name: 'App'
}
</script>

<style scoped>
/* 全局样式 */
* { margin: 0; padding: 0; box-sizing: border-box; }

#app { min-height: 100vh; display: flex; flex-direction: column; background-color: #f0f2f5; }

/* 顶部导航栏 */
.nav-bar { background: #ffffff; padding: 15px 30px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1); border-bottom: 1px solid #e5e7eb; }
.nav-left { display: flex; align-items: center; gap: 30px; }
.nav-left h1 { font-size: 24px; font-weight: 700; color: #1f2937; }
.nav-buttons { display: flex; gap: 10px; }

.nav-btn { padding: 8px 16px; border: 1px solid transparent; background: transparent; color: #4a5568; border-radius: 8px; cursor: pointer; font-weight: 600; transition: all 0.2s ease-in-out; text-decoration: none; }
.nav-btn:hover { background: #f3f4f6; color: #1f2937; }
.nav-btn.active { background: #4f46e5; color: white; }
</style>
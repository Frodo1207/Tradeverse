<template>
  <div class="game-stats">
    <h3>游戏统计</h3>
    <div class="stats-grid">
      <div class="stat-item">
        <span class="stat-label">连接状态:</span>
        <span class="stat-value" :class="{ 'connected': gameState.connected, 'disconnected': !gameState.connected }">
          {{ gameState.connected ? '已连接' : '未连接' }}
        </span>
      </div>
      <div class="stat-item">
        <span class="stat-label">玩家ID:</span>
        <span class="stat-value">{{ gameState.player.id || '未分配' }}</span>
      </div>
      <div class="stat-item">
        <span class="stat-label">玩家名称:</span>
        <span class="stat-value">{{ gameState.player.name || '未设置' }}</span>
      </div>
      <div class="stat-item">
        <span class="stat-label">位置:</span>
        <span class="stat-value">
          ({{ Math.round(gameState.player.x) }}, {{ Math.round(gameState.player.y) }})
        </span>
      </div>
      <div class="stat-item">
        <span class="stat-label">房间:</span>
        <span class="stat-value">{{ gameState.roomId }}</span>
      </div>
      <div class="stat-item">
        <span class="stat-label">在线玩家:</span>
        <span class="stat-value">{{ playerCount }}</span>
      </div>
    </div>
    
    <!-- 其他玩家列表 -->
    <div v-if="Object.keys(gameState.otherPlayers).length > 0" class="other-players">
      <h4>其他玩家</h4>
      <div class="player-list">
        <div 
          v-for="(player, id) in gameState.otherPlayers" 
          :key="id" 
          class="player-item"
        >
          <span class="player-name">{{ player.name }}</span>
          <span class="player-pos">
            ({{ Math.round(player.x) }}, {{ Math.round(player.y) }})
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { computed } from 'vue'

export default {
  name: 'GameStats',
  props: {
    gameState: {
      type: Object,
      required: true
    }
  },
  setup(props) {
    const playerCount = computed(() => {
      return Object.keys(props.gameState.otherPlayers).length + (props.gameState.player.id ? 1 : 0)
    })
    
    return {
      playerCount
    }
  }
}
</script>

<style scoped>
.game-stats {
  background: rgba(0, 0, 0, 0.8);
  color: white;
  padding: 15px;
  border-radius: 8px;
  margin: 10px;
  min-width: 250px;
  font-size: 12px;
}

.game-stats h3 {
  margin: 0 0 10px 0;
  color: #4CAF50;
  font-size: 14px;
}

.stats-grid {
  display: grid;
  gap: 5px;
}

.stat-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 2px 0;
}

.stat-label {
  color: #ccc;
  font-weight: normal;
}

.stat-value {
  color: white;
  font-weight: bold;
}

.connected {
  color: #4CAF50 !important;
}

.disconnected {
  color: #f44336 !important;
}

.other-players {
  margin-top: 15px;
  padding-top: 10px;
  border-top: 1px solid #444;
}

.other-players h4 {
  margin: 0 0 8px 0;
  color: #2196F3;
  font-size: 12px;
}

.player-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.player-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 2px 5px;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 3px;
}

.player-name {
  color: #00ff00;
  font-weight: bold;
}

.player-pos {
  color: #ccc;
  font-size: 10px;
}
</style>
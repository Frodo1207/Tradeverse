<template>
  <div class="game-view">
    <!-- 游戏主内容区 -->
    <div class="game-main">
      <!-- Phaser游戏容器 -->
      <div id="phaser-game"></div>

      <!-- 游戏状态信息 -->
      <div class="game-status">
        <div>状态: <span>{{ statusText }}</span></div>
        <div>操作: 使用WASD键或方向键移动角色</div>
        <div v-if="gameState.player.name">玩家: {{ gameState.player.name }}</div>
      </div>
    </div>

    <!-- 游戏侧边栏 -->
    <div class="game-sidebar">
      <div class="server-status">
        <span :class="['status-dot', { connected: gameState.connected }]"></span>
        服务器状态: {{ gameState.connected ? '已连接' : '未连接' }}
      </div>

      <!-- 照明模式切换 -->
      <div class="lighting-toggle">
        <label>照明模式: </label>
        <button class="toggle-btn" @click="toggleLightingMode">
          切换为{{ currentLightingMode === 'bright' ? '暗黑' : '明亮' }}模式
        </button>
        <div class="lighting-hint">当前: {{ currentLightingMode === 'bright' ? '明亮' : '暗黑' }}</div>
      </div>

      <!-- 地图选择器 -->
      <div class="map-selector">
        <label for="mapSelect">选择地图</label>
        <select id="mapSelect" v-model="selectedMapId">
          <option value="">请选择地图</option>
          <option v-for="map in playableMaps" :key="map.id" :value="map.id">
            {{ map.name }} {{ map.isActive ? '(活动)' : '' }}
          </option>
        </select>
        <button class="load-map-btn" @click="loadSelectedMap" :disabled="!selectedMapId || mapLoading">
          {{ mapLoading ? '加载中...' : '加载地图' }}
        </button>
        <div v-if="mapError" class="map-error">{{ mapError }}</div>
      </div>

      <!-- 聊天窗口 -->
      <div class="chat-container">
        <div class="chat-header">
          <h4>聊天 ({{ gameState.roomId }})</h4>
        </div>
        <div class="chat-messages" ref="chatMessagesRef">
          <div v-if="chatMessages.length === 0" class="chat-empty">
            暂无消息
          </div>
          <div v-for="msg in chatMessages" :key="msg.timestamp" class="chat-message">
            <div class="chat-message-header">
              <span class="chat-player-name">{{ msg.playerName }}</span>
              <span class="chat-timestamp">{{ formatTime(msg.timestamp) }}</span>
            </div>
            <div class="chat-message-content">{{ msg.message }}</div>
          </div>
        </div>
        <div class="chat-input-container">
          <input 
            ref="chatInputRef"
            v-model="chatInput" 
            @keyup.enter="handleChatKeyup"
            @focus="chatInputFocused = true"
            @blur="chatInputFocused = false"
            type="text" 
            class="chat-input" 
            placeholder="输入消息..."
            maxlength="200"
            :disabled="!gameState.connected || !gameState.player.name"
          >
          <button 
            @click="sendChatMessage" 
            class="chat-send-btn"
            :disabled="!gameState.connected || !gameState.player.name || !chatInput.trim()"
          >
            发送
          </button>
        </div>
      </div>

      <GameStats :game-state="gameState" />
    </div>

    <!-- 昵称输入模态框 -->
    <div v-if="showNameInput" class="name-input-modal">
      <div class="name-input-content">
        <div class="welcome-header">
          <div class="welcome-icon">🎮</div>
          <h2>欢迎来到多人游戏世界！</h2>
          <p>请输入您的昵称并选择您喜欢的角色开始冒险</p>
        </div>
        
        <!-- 昵称输入 -->
        <div class="input-section">
          <label class="input-label">✨ 您的昵称</label>
          <div class="input-wrapper">
            <input 
              ref="nameInput"
              v-model="playerName" 
              type="text" 
              class="name-input"
              placeholder="请输入您的昵称..." 
              maxlength="20"
              @keyup.enter="joinGame"
            >
            <div class="input-border"></div>
          </div>
        </div>
        
        <!-- 角色选择 -->
        <div class="character-section">
          <label class="input-label">🎭 选择您的角色</label>
          <div v-if="charactersLoading" class="loading-container">
            <div class="loading-spinner"></div>
            <span class="loading-text">正在加载角色...</span>
          </div>
          <div v-else-if="characters.length === 0" class="no-characters">
            <div class="empty-icon">😔</div>
            <span>暂无可用角色</span>
          </div>
          <div v-else class="character-grid">
            <div 
              v-for="character in characters" 
              :key="character.id"
              :class="['character-card', { selected: selectedCharacterId === character.id }]"
              @click="selectCharacter(character.id)"
            >
              <div class="character-image-wrapper">
                <img :src="`/uploads/characters/${character.fileName}`" :alt="character.name" class="character-image">
                <div class="character-overlay">
                  <div class="check-icon">✓</div>
                </div>
              </div>
              <div class="character-info">
                <div class="character-name">{{ character.name }}</div>
              </div>
            </div>
          </div>
        </div>
        
        <button 
          class="join-game-btn" 
          @click="joinGame"
          :disabled="!selectedCharacterId || charactersLoading || !playerName.trim()"
        >
          <span class="btn-icon">🚀</span>
          <span>开始游戏</span>
        </button>
      </div>
    </div>
  </div>
</template>

<script>
import { ref, reactive, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { GameManager } from '../core/GameManager.js'
import { PhaserManager } from '../core/PhaserManager.js'
import { InputManager } from '../core/InputManager.js'
import GameStats from '../components/GameStats.vue'

export default {
  name: 'GamePage',
  components: { GameStats },
  setup() {
    const route = useRoute()
    let initialRoom = route.query.room
    
    // 如果URL中没有room参数，生成默认roomId并更新URL
    if (!initialRoom) {
      initialRoom = 'room1'
      const url = new URL(window.location)
      url.searchParams.set('room', initialRoom)
      window.history.replaceState({}, '', url)
    }
    
    const gameState = reactive({
      player: { id: null, name: '', x: 200, y: 200, speed: 2 },
      otherPlayers: {},
      camera: { x: 0, y: 0 },
      connected: false,
      roomId: initialRoom
    })

    const showNameInput = ref(false)
    const playerName = ref('')
    const statusText = ref('正在初始化...')
    const nameInput = ref(null)
    
    // 照明模式UI状态
    const currentLightingMode = ref('bright')
    const toggleLightingMode = () => {
      if (!gameManager) return
      const nextMode = currentLightingMode.value === 'bright' ? 'dark' : 'bright'
      // 明亮模式：提高环境光；暗黑模式：降低环境光并开启玩家点光
      if (nextMode === 'bright') {
        gameManager.setGameLighting({ mode: 'bright', ambientColor: [255,255,255], playerLight: { enabled: false } })
      } else {
        gameManager.setGameLighting({ mode: 'dark', ambientColor: [40,40,60], playerLight: { enabled: true, radius: 220, intensity: 1.5, color: [255,165,0] } })
      }
      currentLightingMode.value = nextMode
    }
    
    // 角色选择相关状态
    const characters = ref([])
    const selectedCharacterId = ref('')
    const charactersLoading = ref(false)
    
    // 聊天相关状态
    const chatMessages = ref([])
    const chatInput = ref('')
    const chatMessagesRef = ref(null)
    const chatInputRef = ref(null)
    const chatInputFocused = ref(false)

    let gameManager = null
    let phaserManager = null
    let inputManager = null

    const playerCount = computed(() => {
      return Object.keys(gameState.otherPlayers).length + (gameState.player.id ? 1 : 0)
    })

    // 地图选择相关状态
    const maps = ref([])
    const assets = ref([])
    const selectedMapId = ref('')
    const mapLoading = ref(false)
    const mapError = ref('')

    const playableMaps = computed(() => {
      // 仅展示缺失素材为0的地图
      return maps.value.filter(m => !(m.missingAssets && m.missingAssets.length > 0))
    })

    const loadMapsAssets = async () => {
      try {
        const [mapsData, assetsData] = await Promise.all([
          gameManager.networkManager.getMaps(),
          gameManager.networkManager.getAssets()
        ])
        maps.value = mapsData.data || []
        assets.value = assetsData.data || []

        // 默认选中活动地图（如果存在且可用）
        const active = maps.value.find(m => m.isActive && !(m.missingAssets && m.missingAssets.length > 0))
        if (active) {
          selectedMapId.value = active.id
        }
      } catch (e) {
        console.error('加载地图/资源列表失败:', e)
      }
    }

    const loadCharacters = async () => {
      charactersLoading.value = true
      try {
        const data = await gameManager.networkManager.getCharacters()
        characters.value = data.data || []
        
        // 默认选择第一个角色
        if (characters.value.length > 0) {
          selectedCharacterId.value = characters.value[0].id
        }
      } catch (e) {
        console.error('加载角色列表失败:', e)
        characters.value = []
      } finally {
        charactersLoading.value = false
      }
    }

    const selectCharacter = (characterId) => {
      selectedCharacterId.value = characterId
    }

    const initGame = async () => {
      try {
        statusText.value = '正在连接服务器...'
        gameManager = new GameManager()
        // 将房间ID设置到GameManager状态
        gameManager.gameState.roomId = gameState.roomId

        // 监听照明变化以更新UI当前模式
        gameManager.addEventListener('onLightingChange', (cfg) => {
          currentLightingMode.value = cfg?.mode || 'bright'
        })

        gameManager.addEventListener('onConnectionChange', (data) => {
          gameState.connected = data.connected
          if (data.connected) {
            statusText.value = '服务器连接成功'
            showNameInput.value = true
            loadCharacters() // 加载角色列表
            nextTick(() => {
              if (nameInput.value) nameInput.value.focus()
            })
          } else {
            statusText.value = '服务器连接断开'
          }
        })

        gameManager.addEventListener('onGameStateUpdate', (newState) => {
          Object.assign(gameState, newState)
        })

        gameManager.addEventListener('onWelcome', (data) => {
          statusText.value = '游戏已连接，等待其他玩家...'
        })

        gameManager.addEventListener('onSnapshot', (data) => {
          statusText.value = `游戏进行中 - 玩家数: ${Object.keys(data.players).length}`
        })
        
        // 添加聊天消息监听器
        gameManager.addEventListener('onChatMessage', (message) => {
          chatMessages.value.push(message)
          // 自动滚动到底部
          nextTick(() => {
            if (chatMessagesRef.value) {
              chatMessagesRef.value.scrollTop = chatMessagesRef.value.scrollHeight
            }
          })
        })

        phaserManager = new PhaserManager(gameManager)
        inputManager = new InputManager(gameManager)

        await gameManager.start()
        await nextTick()
        phaserManager.init('phaser-game')

        statusText.value = '游戏初始化完成'

        // 加载地图与资源列表供选择
        loadMapsAssets()
      } catch (error) {
        console.error('游戏初始化失败:', error)
        statusText.value = error.message || '游戏初始化失败'
      }
    }

    const loadSelectedMap = async () => {
      if (!selectedMapId.value) return
      mapError.value = ''
      mapLoading.value = true
      try {
        const mapInfo = maps.value.find(m => m.id === selectedMapId.value)
        if (!mapInfo) throw new Error('未找到所选地图')
        if (mapInfo.missingAssets && mapInfo.missingAssets.length > 0) {
          throw new Error('该地图存在缺失素材，无法加载：' + mapInfo.missingAssets.join(', '))
        }
        const mapFileUrl = gameManager.networkManager.getMapFileUrl(mapInfo.fileName)
        const resp = await fetch(mapFileUrl)
        const mapData = await resp.json()
        
        // 切换到新房间（使用地图ID作为房间ID）
        const newRoomId = `map_${selectedMapId.value}`
        gameState.roomId = newRoomId
        
        // 清空聊天消息（每个地图的聊天独立）
        chatMessages.value = []
        if (gameManager) {
          gameManager.clearChatMessages()
        }
        
        // 断开当前连接并重新连接到新房间
        if (gameManager) {
          // 清理旧的游戏状态
          gameManager.gameState.player.id = null
          gameManager.gameState.player.name = ''
          gameManager.gameState.otherPlayers = {}
          gameManager.gameState.connected = false
          gameManager.gameState.roomId = newRoomId
          
          // 重置预测位置
          gameManager.prediction = { x: 0, y: 0 }
          gameManager.serverPosition = { x: 0, y: 0 }
          
          if (gameManager.ws && gameManager.ws.readyState === WebSocket.OPEN) {
            gameManager.ws.close(1000, '切换房间')
          }
          // 等待连接关闭后重新连接
          setTimeout(() => {
            gameManager.connectWebSocket()
          }, 100)
        }
        
        // 清理PhaserManager中的其他玩家精灵
        if (phaserManager) {
          // 清理所有其他玩家精灵
          for (const playerId in phaserManager.otherPlayerSprites) {
            phaserManager.otherPlayerSprites[playerId].sprite.destroy()
            phaserManager.otherPlayerSprites[playerId].nameText.destroy()
          }
          phaserManager.otherPlayerSprites = {}
          
          // 重置玩家位置到地图中心
          if (phaserManager.player) {
            phaserManager.player.setPosition(200, 200)
            if (phaserManager.player.body) {
              phaserManager.player.body.reset(200, 200)
            }
          }
          
          // 重置火把光源位置
          if (phaserManager.torchLight) {
            phaserManager.torchLight.x = 200
            phaserManager.torchLight.y = 200
          }
        }
        
        // 使用 PhaserManager 动态加载地图
        if (phaserManager && phaserManager.scene) {
          phaserManager.loadCustomMap(mapData, assets.value)
          statusText.value = `已切换到房间：${newRoomId}，地图：${mapInfo.name}`
        } else {
          throw new Error('Phaser 场景未就绪')
        }
        
        // 更新URL以反映房间变化
        const url = new URL(window.location)
        url.searchParams.set('room', newRoomId)
        window.history.pushState({}, '', url)
        
      } catch (e) {
        console.error('加载地图失败:', e)
        mapError.value = e.message || '加载地图失败'
      } finally {
        mapLoading.value = false
      }
    }

    const joinGame = async () => {
      const name = playerName.value.trim() || '匿名玩家'
      if (gameManager && selectedCharacterId.value) {
        await gameManager.joinGame(name, selectedCharacterId.value)
        showNameInput.value = false
        statusText.value = '正在加入游戏...'
      }
    }
    
    // 聊天相关方法
    const sendChatMessage = () => {
      if (chatInput.value.trim() && gameManager) {
        gameManager.sendChatMessage(chatInput.value.trim())
        chatInput.value = ''
      }
    }
    
    const handleChatKeyup = (event) => {
      // 只有在聊天输入框获得焦点时才处理回车键
      if (chatInputFocused.value && event.key === 'Enter') {
        sendChatMessage()
      }
    }
    
    const formatTime = (timestamp) => {
      const date = new Date(timestamp)
      return date.toLocaleTimeString('zh-CN', { 
        hour: '2-digit', 
        minute: '2-digit' 
      })
    }

    onMounted(() => {
      initGame()
    })

    onUnmounted(() => {
      if (inputManager) inputManager.destroy()
      if (phaserManager) phaserManager.destroy()
      if (gameManager) gameManager.destroy()
    })

    return {
      gameState,
      showNameInput,
      playerName,
      statusText,
      nameInput,
      playerCount,
      joinGame,
      // 照明模式UI
      currentLightingMode,
      toggleLightingMode,
      // 角色选择相关
      characters,
      selectedCharacterId,
      charactersLoading,
      selectCharacter,
      // 地图选择相关
      maps,
      assets,
      selectedMapId,
      playableMaps,
      mapLoading,
      mapError,
      loadSelectedMap,
      // 聊天相关
      chatMessages,
      chatInput,
      chatMessagesRef,
      chatInputRef,
      chatInputFocused,
      sendChatMessage,
      handleChatKeyup,
      formatTime
    }
  }
}
</script>

<style scoped>
.server-status {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: #718096;
}

.status-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #e53e3e;
  transition: background-color 0.3s ease;
}

.status-dot.connected {
  background: #38a169;
}

/* 游戏视图容器 */
.game-view {
  flex: 1;
  display: flex;
  position: relative;
  padding: 20px;
  gap: 20px;
}

.game-main {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.game-sidebar {
  width: 280px;
  background: #ffffff;
  padding: 20px;
  border-radius: 12px;
  box-shadow: 0 2px 4px rgba(0,0,0,0.05);
}

.lighting-toggle {
  margin: 0 0 16px 0;
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
}

.toggle-btn {
  width: 100%;
  padding: 10px 12px;
  background: #10b981;
  color: white;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
  margin-top: 6px;
}

.map-selector {
  margin: 10px 0 20px 0;
}

.map-selector label {
  display: block;
  font-size: 14px;
  color: #4a5568;
  margin-bottom: 8px;
}

.map-selector select {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  font-size: 14px;
  margin-bottom: 8px;
}

.load-map-btn {
  width: 100%;
  padding: 10px 12px;
  background: #4f46e5;
  color: white;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
}

.load-map-btn:disabled {
  background: #a5b4fc;
  cursor: not-allowed;
}

.lighting-hint {
  margin-top: 6px;
  font-size: 12px;
  color: #64748b;
}

/* 昵称输入和角色选择模态框样式 */
.name-input-modal {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(8px);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 2000;
  animation: fadeIn 0.3s ease-out;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.name-input-content {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  padding: 40px;
  border-radius: 24px;
  text-align: center;
  max-width: 480px;
  width: 90%;
  color: white;
  box-shadow: 0 25px 50px rgba(0, 0, 0, 0.3);
  animation: slideUp 0.4s ease-out;
  position: relative;
  overflow: hidden;
}

.name-input-content::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: linear-gradient(135deg, rgba(255,255,255,0.1) 0%, rgba(255,255,255,0.05) 100%);
  pointer-events: none;
}

@keyframes slideUp {
  from {
    transform: translateY(30px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

.welcome-header {
  margin-bottom: 32px;
  position: relative;
  z-index: 1;
}

.welcome-icon {
  font-size: 48px;
  margin-bottom: 16px;
  animation: bounce 2s infinite;
}

@keyframes bounce {
  0%, 20%, 50%, 80%, 100% {
    transform: translateY(0);
  }
  40% {
    transform: translateY(-10px);
  }
  60% {
    transform: translateY(-5px);
  }
}

.welcome-header h2 {
  margin: 0 0 12px 0;
  font-size: 28px;
  font-weight: 700;
  text-shadow: 0 2px 4px rgba(0,0,0,0.3);
}

.welcome-header p {
  margin: 0;
  font-size: 16px;
  opacity: 0.9;
  line-height: 1.5;
}

.input-section, .character-section {
  margin-bottom: 28px;
  position: relative;
  z-index: 1;
}

.input-label {
  display: block;
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 12px;
  text-align: left;
  text-shadow: 0 1px 2px rgba(0,0,0,0.2);
}

.input-wrapper {
  position: relative;
}

.name-input {
  width: 100%;
  padding: 16px 20px;
  border: none;
  border-radius: 16px;
  font-size: 16px;
  background: rgba(255, 255, 255, 0.95);
  color: #333;
  box-shadow: 0 4px 12px rgba(0,0,0,0.1);
  transition: all 0.3s ease;
  outline: none;
  box-sizing: border-box;
}

.name-input:focus {
  background: white;
  box-shadow: 0 6px 20px rgba(0,0,0,0.15);
  transform: translateY(-2px);
}

.name-input::placeholder {
  color: #999;
}

.input-border {
  position: absolute;
  bottom: 0;
  left: 50%;
  width: 0;
  height: 3px;
  background: linear-gradient(90deg, #ff6b6b, #4ecdc4);
  border-radius: 2px;
  transition: all 0.3s ease;
  transform: translateX(-50%);
}

.name-input:focus + .input-border {
  width: 100%;
}

.loading-container {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  backdrop-filter: blur(10px);
}

.loading-spinner {
  width: 24px;
  height: 24px;
  border: 3px solid rgba(255, 255, 255, 0.3);
  border-top: 3px solid white;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

.loading-text {
  font-size: 14px;
  opacity: 0.9;
}

.no-characters {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 32px;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  backdrop-filter: blur(10px);
}

.empty-icon {
  font-size: 32px;
}

.character-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 16px;
  margin-top: 16px;
}

.character-card {
  background: rgba(255, 255, 255, 0.1);
  border: 2px solid rgba(255, 255, 255, 0.2);
  border-radius: 20px;
  padding: 16px;
  cursor: pointer;
  transition: all 0.3s ease;
  backdrop-filter: blur(10px);
  position: relative;
  overflow: hidden;
}

.character-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 24px rgba(0,0,0,0.2);
  border-color: rgba(255, 255, 255, 0.4);
}

.character-card.selected {
  background: rgba(255, 255, 255, 0.2);
  border-color: #4ecdc4;
  box-shadow: 0 8px 32px rgba(78, 205, 196, 0.3);
  transform: translateY(-2px);
}

.character-card.selected .character-overlay {
  opacity: 1;
}

.character-image-wrapper {
  position: relative;
  margin-bottom: 12px;
}

.character-image {
  width: 80px;
  height: 80px;
  border-radius: 50%;
  object-fit: cover;
  border: 3px solid rgba(255, 255, 255, 0.3);
  transition: all 0.3s ease;
}

.character-card:hover .character-image {
  border-color: rgba(255, 255, 255, 0.6);
}

.character-card.selected .character-image {
  border-color: #4ecdc4;
}

.character-overlay {
  position: absolute;
  top: 0;
  right: 0;
  width: 28px;
  height: 28px;
  background: #4ecdc4;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: all 0.3s ease;
  transform: translate(8px, -8px);
}

.check-icon {
  color: white;
  font-size: 16px;
  font-weight: bold;
}

.character-info {
  text-align: center;
}

.character-name {
  font-size: 14px;
  font-weight: 600;
  color: white;
  text-shadow: 0 1px 2px rgba(0,0,0,0.3);
}

.join-game-btn {
  background: linear-gradient(135deg, #ff6b6b 0%, #ee5a24 100%);
  color: white;
  border: none;
  padding: 16px 32px;
  border-radius: 50px;
  font-size: 18px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
  box-shadow: 0 6px 20px rgba(255, 107, 107, 0.3);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0 auto;
  min-width: 180px;
  position: relative;
  z-index: 1;
  overflow: hidden;
}

.join-game-btn::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent);
  transition: left 0.5s;
}

.join-game-btn:hover::before {
  left: 100%;
}

.join-game-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 25px rgba(255, 107, 107, 0.4);
}

.join-game-btn:active {
  transform: translateY(0);
}

.join-game-btn:disabled {
  background: linear-gradient(135deg, #95a5a6 0%, #7f8c8d 100%);
  cursor: not-allowed;
  transform: none;
  box-shadow: 0 4px 12px rgba(149, 165, 166, 0.2);
}

.join-game-btn:disabled:hover {
  transform: none;
  box-shadow: 0 4px 12px rgba(149, 165, 166, 0.2);
}

.btn-icon {
  font-size: 20px;
}

/* 聊天窗口样式 */
.chat-container {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  overflow: hidden;
  margin-bottom: 20px;
}

.chat-header {
  background: #4f46e5;
  color: white;
  padding: 12px 16px;
  border-bottom: 1px solid #e2e8f0;
}

.chat-header h4 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.chat-messages {
  height: 200px;
  overflow-y: auto;
  padding: 12px;
  background: white;
}

.chat-empty {
  text-align: center;
  color: #9ca3af;
  font-size: 14px;
  padding: 20px;
}

.chat-message {
  margin-bottom: 12px;
  padding: 8px 12px;
  background: #f1f5f9;
  border-radius: 8px;
  border-left: 3px solid #4f46e5;
}

.chat-message-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.chat-player-name {
  font-weight: 600;
  color: #4f46e5;
  font-size: 13px;
}

.chat-timestamp {
  font-size: 11px;
  color: #6b7280;
}

.chat-message-content {
  color: #374151;
  font-size: 14px;
  line-height: 1.4;
  word-wrap: break-word;
}

.chat-input-container {
  display: flex;
  padding: 12px;
  background: #f8fafc;
  border-top: 1px solid #e2e8f0;
  gap: 8px;
}

.chat-input {
  flex: 1;
  padding: 8px 12px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  font-size: 14px;
  outline: none;
  transition: border-color 0.2s ease;
}

.chat-input:focus {
  border-color: #4f46e5;
  box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.1);
}

.chat-input:disabled {
  background: #f3f4f6;
  color: #9ca3af;
  cursor: not-allowed;
}

.chat-send-btn {
  padding: 8px 16px;
  background: #4f46e5;
  color: white;
  border: none;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.2s ease;
}

.chat-send-btn:hover:not(:disabled) {
  background: #4338ca;
}

.chat-send-btn:disabled {
  background: #9ca3af;
  cursor: not-allowed;
}

/* 响应式设计 */
@media (max-width: 600px) {
  .name-input-content {
    padding: 32px 24px;
    margin: 20px;
  }
  
  .welcome-header h2 {
    font-size: 24px;
  }
  
  .character-grid {
    grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
    gap: 12px;
  }
  
  .character-image {
    width: 60px;
    height: 60px;
  }
  
  .chat-messages {
    height: 150px;
  }
}
</style>
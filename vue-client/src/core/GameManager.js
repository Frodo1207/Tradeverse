import NetworkManager from './NetworkManager.js';

/**
 * 游戏核心管理类
 * 负责游戏状态管理、玩家数据等核心逻辑
 */
export class GameManager {
  constructor() {
    this.networkManager = new NetworkManager();
    this.lastPlayerName = ''; // 记住玩家名称用于重连后自动加入
    this.lastCharacterId = null; // 记住角色ID用于重连后自动加入
    this.gameState = {
      player: {
        id: null,
        name: '',
        x: 200,
        y: 200,
        speed: 2,
        characterId: null,
        characterFileName: null,
        characterInfo: null
      },
      otherPlayers: {},
      camera: {
        x: 0,
        y: 0
      },
      connected: false,
      roomId: 'room1',
      // 新增：照明全局配置与房间覆盖
      lighting: {
        mode: 'bright',
        ambientColor: [255, 255, 255],
        playerLight: { enabled: false, radius: 220, intensity: 1.5, color: [255, 165, 0] }
      },
      roomLighting: {}
    };
    
    // 输入状态跟踪
    this.inputState = {
      up: false,
      down: false,
      left: false,
      right: false
    };
    
    // 客户端预测和插值
    this.prediction = { x: 0, y: 0 };
    this.serverPosition = { x: 0, y: 0 };
    this.lastServerUpdate = 0;
    this.PLAYER_SPEED = 160; // 像素/秒，与服务器保持一致
    this.INTERPOLATION_FACTOR = 0.15; // 插值系数
    
    // 事件监听器
    this.eventListeners = {
      onConnectionChange: [],
      onPlayerUpdate: [],
      onGameStateUpdate: [],
      onWelcome: [],
      onSnapshot: [],
      onChatMessage: [],
      // 新增：照明配置变化事件
      onLightingChange: []
    };
    
    this.setupNetworkListeners();
    
    // 聊天消息历史
    this.chatMessages = [];
    
    this.setupEventListeners();
  }
  
  /**
   * 设置网络事件监听器
   */
  setupNetworkListeners() {
    // 监听网络连接状态变化
    this.networkManager.addEventListener('onOpen', (data) => {
      console.log('WebSocket连接已建立');
      this.gameState.connected = true;
      this.emit('onConnectionChange', { connected: true });
      console.log('等待服务器welcome消息...');
      
      // 连接建立后，通知前端当前房间的照明配置（应用默认或房间覆盖）
      const effective = this.getEffectiveLighting(this.gameState.roomId);
      this.emit('onLightingChange', effective);
      
      // 如果有记住的玩家名称和角色ID，自动重新加入游戏
      if (this.lastPlayerName && this.lastCharacterId) {
        console.log('自动重新加入游戏，玩家名称:', this.lastPlayerName, '角色ID:', this.lastCharacterId);
        this.joinGame(this.lastPlayerName, this.lastCharacterId);
      }
    });
    
    this.networkManager.addEventListener('onClose', (data) => {
      console.log('WebSocket连接已关闭, 代码:', data.code, '原因:', data.reason);
      this.gameState.connected = false;
      this.emit('onConnectionChange', { connected: false });
      
      // 清空其他玩家
      this.gameState.otherPlayers = {};
      this.emit('onGameStateUpdate', this.gameState);
    });
    
    this.networkManager.addEventListener('onError', (error) => {
      console.error('WebSocket错误:', error);
    });
    
    this.networkManager.addEventListener('onMessage', (message) => {
      this.handleWebSocketMessage(message);
    });
  }

  /**
   * 设置页面事件监听器（GameManager 自身）
   */
  setupEventListeners() {
    // 页面关闭时，清理资源
    this._handleBeforeUnload = () => {
      try {
        this.destroy();
      } catch (e) {
        // 忽略清理过程中的错误
      }
    };
    window.addEventListener('beforeunload', this._handleBeforeUnload);
  }
  
  /**
   * 添加事件监听器
   */
  addEventListener(event, callback) {
    if (this.eventListeners[event]) {
      this.eventListeners[event].push(callback);
    }
  }
  
  /**
   * 移除事件监听器
   */
  removeEventListener(event, callback) {
    if (this.eventListeners[event]) {
      const index = this.eventListeners[event].indexOf(callback);
      if (index > -1) {
        this.eventListeners[event].splice(index, 1);
      }
    }
  }
  
  /**
   * 触发事件
   */
  emit(event, data) {
    if (this.eventListeners[event]) {
      this.eventListeners[event].forEach(callback => callback(data));
    }
  }
  
  /**
   * 连接WebSocket
   */
  connectWebSocket() {
    const room = this.gameState.roomId || 'room1';
    this.networkManager.connect(room);
  }
  
  /**
   * 处理WebSocket消息
   */
  handleWebSocketMessage(message) {
    switch (message.type) {
      case 'welcome':
        this.gameState.player.id = message.data.id;
        this.gameState.player.x = message.data.x;
        this.gameState.player.y = message.data.y;
        console.log('收到服务器欢迎消息，玩家ID:', this.gameState.player.id, '位置:', message.data.x, message.data.y);
        this.emit('onWelcome', message.data);
        this.emit('onGameStateUpdate', this.gameState);
        break;
        
      case 'snapshot':
        if (message.data.players) {
          this.lastServerUpdate = Date.now();
          
          // 记录快照中的玩家数量
          const playerCount = Object.keys(message.data.players).length;
          const otherPlayerCount = playerCount - (message.data.players[this.gameState.player.id] ? 1 : 0);
          // 节流调试日志：最多每秒打印一次
          if (import.meta.env.DEV) {
            const now = Date.now();
            if (!this._lastSnapshotLogTs || now - this._lastSnapshotLogTs > 1000) {
              console.debug(`收到快照：总玩家 ${playerCount}，其他玩家 ${otherPlayerCount}`);
              this._lastSnapshotLogTs = now;
            }
          }
          
          // 更新所有玩家状态
          for (const [playerId, playerData] of Object.entries(message.data.players)) {
            if (playerId === this.gameState.player.id) {
              // 更新服务器权威位置，但使用插值平滑移动
              this.serverPosition.x = playerData.x;
              this.serverPosition.y = playerData.y;
              this.gameState.player.x = playerData.x;
              this.gameState.player.y = playerData.y;
              
              // 如果是第一次接收位置，直接设置
              if (this.prediction.x === 0 && this.prediction.y === 0) {
                this.prediction.x = playerData.x;
                this.prediction.y = playerData.y;
              }
              
              this.emit('onPlayerUpdate', {
                type: 'self',
                data: playerData
              });
            } else {
              // 检查是否是新玩家
              const isNewPlayer = !this.gameState.otherPlayers[playerId];
              if (isNewPlayer) {
                console.log(`新玩家加入：${playerId} (${playerData.name})`);
              }
              
              // 更新其他玩家
              this.gameState.otherPlayers[playerId] = {
                id: playerId,
                name: playerData.name,
                x: playerData.x,
                y: playerData.y,
                characterId: playerData.characterId
              };
            }
          }
          
          // 移除已离开的玩家
          const playersToRemove = [];
          for (const playerId in this.gameState.otherPlayers) {
            if (!message.data.players[playerId]) {
              playersToRemove.push(playerId);
            }
          }
          
          // 批量移除离开的玩家
          for (const playerId of playersToRemove) {
            console.log(`玩家离开：${playerId} (${this.gameState.otherPlayers[playerId]?.name || '未知'})`);
            delete this.gameState.otherPlayers[playerId];
          }
          
          if (playersToRemove.length > 0) {
            console.log(`移除了 ${playersToRemove.length} 个离开的玩家`);
          }
          
          this.emit('onSnapshot', message.data);
          this.emit('onGameStateUpdate', this.gameState);
        }
        break;
        
      case 'player_join':
        console.log('玩家加入确认:', message.data)
        if (message.data && message.data.roomId) {
          this.gameState.roomId = message.data.roomId
          this.emit('onGameStateUpdate', this.gameState)
        }
        break
        
      case 'chat':
        // 处理聊天消息
        if (message.data) {
          this.chatMessages.push(message.data);
          this.emit('onChatMessage', message.data);
        }
        break
        
      default:
        console.log('未知消息类型:', message.type)
    }
  }
  
  /**
   * 发送WebSocket消息
   */
  sendMessage(type, data) {
    return this.networkManager.sendMessage(type, data);
  }
  
  /**
   * 发送聊天消息
   */
  sendChatMessage(message) {
    return this.networkManager.sendChatMessage(message);
  }
  
  /**
   * 获取聊天消息历史
   */
  getChatMessages() {
    return this.chatMessages;
  }
  
  /**
   * 清空聊天消息历史
   */
  clearChatMessages() {
    this.chatMessages = [];
  }
  
  /**
   * 加入游戏
   */
  async joinGame(playerName, characterId) {
    this.gameState.player.name = playerName;
    this.gameState.player.characterId = characterId;
    this.lastPlayerName = playerName; // 记住玩家名称
    this.lastCharacterId = characterId; // 记住角色ID
    
    // 获取角色信息
    try {
      const data = await this.networkManager.getCharacters();
      const character = data.data.find(c => c.id === characterId);
      if (character) {
        this.gameState.player.characterFileName = character.fileName;
        this.gameState.player.characterInfo = character;
        // 角色信息就绪，通知前端以便立即更新玩家精灵
        this.emit('onGameStateUpdate', this.gameState);
      }
    } catch (error) {
      console.error('获取角色信息失败:', error);
    }
    
    this.networkManager.sendPlayerJoin(playerName, this.gameState.roomId, characterId);
  }
  
  /**
   * 发送输入状态到服务器
   */
  sendInputState() {
    if (!this.gameState.connected) return;
    
    this.networkManager.sendInputState({
      up: this.inputState.up,
      down: this.inputState.down,
      left: this.inputState.left,
      right: this.inputState.right
    });
  }
  
  /**
   * 更新输入状态
   */
  updateInput(key, pressed) {
    let inputChanged = false;
    
    switch (key) {
      case 'up':
        if (this.inputState.up !== pressed) {
          this.inputState.up = pressed;
          inputChanged = true;
        }
        break;
      case 'down':
        if (this.inputState.down !== pressed) {
          this.inputState.down = pressed;
          inputChanged = true;
        }
        break;
      case 'left':
        if (this.inputState.left !== pressed) {
          this.inputState.left = pressed;
          inputChanged = true;
        }
        break;
      case 'right':
        if (this.inputState.right !== pressed) {
          this.inputState.right = pressed;
          inputChanged = true;
        }
        break;
    }
    
    if (inputChanged) {
      this.sendInputState();
    }
  }
  
  /**
   * 获取游戏状态
   */
  getGameState() {
    return this.gameState;
  }
  
  // 新增：照明配置API
  /** 设置全局照明（所有房间默认） */
  setGameLighting(config) {
    this.gameState.lighting = { ...this.gameState.lighting, ...config };
    const effective = this.getEffectiveLighting(this.gameState.roomId);
    this.emit('onLightingChange', effective);
    this.emit('onGameStateUpdate', this.gameState);
  }
  
  /** 设置房间照明（覆盖全局） */
  setRoomLighting(roomId, config) {
    const prev = this.gameState.roomLighting[roomId] || {};
    this.gameState.roomLighting[roomId] = { ...prev, ...config };
    const effective = this.getEffectiveLighting(roomId);
    this.emit('onLightingChange', effective);
    this.emit('onGameStateUpdate', this.gameState);
  }
  
  /** 获取最终生效的照明配置 */
  getEffectiveLighting(roomId) {
    const roomCfg = this.gameState.roomLighting[roomId];
    if (roomCfg) {
      // 返回合并的配置（房间覆盖全局）
      const base = this.gameState.lighting || {};
      return {
        mode: roomCfg.mode || base.mode || 'bright',
        ambientColor: roomCfg.ambientColor || base.ambientColor || [255, 255, 255],
        playerLight: { ...(base.playerLight || {}), ...(roomCfg.playerLight || {}) }
      };
    }
    return this.gameState.lighting || { mode: 'bright', ambientColor: [255,255,255], playerLight: { enabled: false, radius: 220, intensity: 1.5, color: [255,165,0] } };
  }
  
  /**
   * 检查服务器连接
   */
  async checkServerConnection() {
    return this.networkManager.checkServerConnection();
  }
  
  /**
   * 启动游戏连接
   */
  async start() {
    const serverAvailable = await this.checkServerConnection();
    if (serverAvailable) {
      this.connectWebSocket();
      return true;
    } else {
      throw new Error('无法连接到服务器，请确保Go服务器正在运行在端口9001');
    }
  }
  
  /**
   * 销毁游戏管理器
   */
  destroy() {
    // 解除页面事件监听
    if (this._handleBeforeUnload) {
      window.removeEventListener('beforeunload', this._handleBeforeUnload)
      this._handleBeforeUnload = null
    }
    
    this.networkManager.destroy();
    this.eventListeners = {
      onConnectionChange: [],
      onPlayerUpdate: [],
      onGameStateUpdate: [],
      onWelcome: [],
      onSnapshot: [],
      onChatMessage: [],
      onLightingChange: []
    };
  }
}
/**
 * 网络管理器
 * 负责所有网络通信功能，包括WebSocket连接、HTTP请求等
 */
export default class NetworkManager {
  constructor() {
    this.ws = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;
    this.reconnectDelay = 2000;
    this.baseUrl = 'http://localhost:9001';
    this.wsUrl = 'ws://localhost:9001/ws';
    
    // 事件监听器
    this.eventListeners = {
      onOpen: [],
      onClose: [],
      onError: [],
      onMessage: [],
      onReconnect: []
    };
    
    this.setupEventListeners();
  }
  
  /**
   * 设置页面事件监听器
   */
  setupEventListeners() {
    // 页面关闭时清理WebSocket连接
    window.addEventListener('beforeunload', () => {
      this.disconnect(1000, '页面关闭');
    });
    
    // 页面可见性变化处理
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.isConnected() && this.reconnectAttempts < this.maxReconnectAttempts) {
        this.connect();
      }
    });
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
  connect(roomId = 'room1') {
    const wsUrl = `${this.wsUrl}?room=${encodeURIComponent(roomId)}`;
    this.ws = new WebSocket(wsUrl);

    this.ws.onopen = () => {
      if (import.meta.env.DEV) console.debug('WebSocket连接已建立');
      this.reconnectAttempts = 0;
      this.emit('onOpen', { connected: true });
    };

    this.ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        this.emit('onMessage', message);
      } catch (error) {
        console.error('解析WebSocket消息失败:', error);
      }
    };

    this.ws.onclose = (event) => {
      if (import.meta.env.DEV) console.debug('WebSocket连接已关闭, 代码:', event.code, '原因:', event.reason);
      this.emit('onClose', { code: event.code, reason: event.reason });

      // 只有在非正常关闭时才尝试重连
      if (event.code !== 1000 && event.code !== 1001 && this.reconnectAttempts < this.maxReconnectAttempts) {
        this.reconnectAttempts++;
        if (import.meta.env.DEV) console.debug(`尝试重连... (${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
        this.emit('onReconnect', { attempt: this.reconnectAttempts, max: this.maxReconnectAttempts });
        setTimeout(() => this.connect(roomId), this.reconnectDelay);
      }
    };

    this.ws.onerror = (error) => {
      console.error('WebSocket错误:', error);
      this.emit('onError', error);
    };
  }
  
  /**
   * 断开WebSocket连接
   */
  disconnect(code = 1000, reason = '主动断开') {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.close(code, reason);
    }
  }
  
  /**
   * 检查连接状态
   */
  isConnected() {
    return this.ws && this.ws.readyState === WebSocket.OPEN;
  }
  
  /**
   * 发送WebSocket消息
   */
  sendMessage(type, data) {
    if (this.isConnected()) {
      this.ws.send(JSON.stringify({ type: type, data: data }));
      return true;
    } else {
      console.warn('WebSocket未连接，无法发送消息');
      return false;
    }
  }
  
  /**
   * 发送玩家加入消息
   */
  sendPlayerJoin(playerName, roomId, characterId) {
    return this.sendMessage('player_join', {
      playerName: playerName,
      roomId: roomId,
      characterId: characterId
    });
  }
  
  /**
   * 发送输入状态消息
   */
  sendInputState(inputState) {
    return this.sendMessage('input', inputState);
  }
  
  /**
   * 发送聊天消息
   */
  sendChatMessage(message) {
    if (message && message.trim()) {
      return this.sendMessage('chat', { message: message.trim() });
    }
    return false;
  }
  
  /**
   * HTTP请求基础方法
   */
  async request(endpoint, options = {}) {
    const url = `${this.baseUrl}${endpoint}`;
    const defaultOptions = {
      method: 'GET',
      mode: 'cors',
      headers: {
        'Content-Type': 'application/json'
      }
    };
    
    try {
      const response = await fetch(url, { ...defaultOptions, ...options });
      if (!response.ok) {
        throw new Error(`HTTP错误: ${response.status} ${response.statusText}`);
      }
      return response;
    } catch (error) {
      console.error(`请求失败 ${endpoint}:`, error);
      throw error;
    }
  }
  
  /**
   * 检查服务器连接
   */
  async checkServerConnection() {
    try {
      if (import.meta.env.DEV) console.debug('正在检查服务器连接...');
      const response = await this.request('/api/map');
      if (import.meta.env.DEV) console.debug('服务器连接成功');
      return true;
    } catch (error) {
      console.error('服务器连接失败:', error);
      return false;
    }
  }
  
  /**
   * 获取地图数据
   */
  async getMap() {
    const response = await this.request('/api/map');
    return response.json();
  }
  
  /**
   * 获取瓦片集数据
   */
  async getTileset() {
    const response = await this.request('/api/tileset');
    return response.json();
  }
  
  /**
   * 获取地图列表
   */
  async getMaps() {
    const response = await this.request('/api/admin/maps');
    return response.json();
  }
  
  /**
   * 获取资源列表
   */
  async getAssets() {
    const response = await this.request('/api/admin/assets');
    return response.json();
  }
  
  /**
   * 获取角色列表
   */
  async getCharacters() {
    const response = await this.request('/api/admin/characters');
    return response.json();
  }
  
  /**
   * 上传地图文件
   */
  async uploadMap(file) {
    const formData = new FormData();
    formData.append('file', file);
    
    const response = await this.request('/api/admin/upload/map', {
      method: 'POST',
      body: formData,
      headers: {} // 移除Content-Type让浏览器自动设置
    });
    return response.json();
  }
  
  /**
   * 上传资源文件
   */
  async uploadAsset(file) {
    const formData = new FormData();
    formData.append('file', file);
    
    const response = await this.request('/api/admin/upload/asset', {
      method: 'POST',
      body: formData,
      headers: {} // 移除Content-Type让浏览器自动设置
    });
    return response.json();
  }
  
  /**
   * 上传角色文件
   */
  async uploadCharacter(file, name = '') {
    const formData = new FormData();
    formData.append('file', file);
    if (name.trim()) {
      formData.append('name', name.trim());
    }
    
    const response = await this.request('/api/admin/upload/character', {
      method: 'POST',
      body: formData,
      headers: {} // 移除Content-Type让浏览器自动设置
    });
    return response.json();
  }
  
  /**
   * 删除地图
   */
  async deleteMap(id) {
    const response = await this.request(`/api/admin/maps/${id}`, {
      method: 'DELETE'
    });
    return response.json();
  }
  
  /**
   * 删除资源
   */
  async deleteAsset(id) {
    const response = await this.request(`/api/admin/assets/${id}`, {
      method: 'DELETE'
    });
    return response.json();
  }
  
  /**
   * 删除角色
   */
  async deleteCharacter(id) {
    const response = await this.request(`/api/admin/characters/${id}`, {
      method: 'DELETE'
    });
    return response.json();
  }
  
  /**
   * 设置活动地图
   */
  async setActiveMap(id) {
    const response = await this.request(`/api/admin/maps/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ active: true })
    });
    return response.json();
  }
  
  /**
   * 获取地图数据文件内容
   */
  async getMapData(fileName) {
    const response = await this.request(`/uploads/maps/${fileName}`);
    return response.json();
  }
  
  /**
   * 获取地图文件URL
   */
  getMapFileUrl(fileName) {
    return `${this.baseUrl}/uploads/maps/${fileName}`;
  }
  
  /**
   * 获取资源文件URL
   */
  getAssetFileUrl(fileName) {
    return `${this.baseUrl}/uploads/assets/${fileName}`;
  }
  
  /**
   * 获取角色文件URL
   */
  getCharacterFileUrl(fileName) {
    return `${this.baseUrl}/uploads/characters/${fileName}`;
  }
  
  /**
   * 销毁网络管理器
   */
  destroy() {
    this.disconnect(1000, '网络管理器销毁');
    this.eventListeners = {
      onOpen: [],
      onClose: [],
      onError: [],
      onMessage: [],
      onReconnect: []
    };
  }
}
# Vue多人游戏客户端

基于Vue.js + Phaser.js的多人在线游戏客户端，重构自原HTML版本。

## 项目结构

```
vue-client/
├── package.json          # 项目依赖配置
├── vite.config.js        # Vite构建配置
├── index.html           # 入口HTML文件
├── src/
│   ├── main.js          # Vue应用入口
│   ├── App.vue          # 主组件
│   ├── style.css        # 全局样式
│   └── core/            # 核心逻辑模块
│       ├── GameManager.js    # 游戏状态管理
│       ├── PhaserManager.js  # Phaser引擎管理
│       └── InputManager.js   # 输入处理管理
└── README.md
```

## 核心模块说明

### GameManager.js
- **功能**: 游戏核心状态管理
- **职责**: 
  - WebSocket连接管理
  - 游戏状态维护
  - 服务器消息处理
  - 事件系统管理
  - 客户端预测逻辑

### PhaserManager.js
- **功能**: Phaser游戏引擎管理
- **职责**:
  - 游戏场景创建和管理
  - 精灵渲染和动画
  - 地图加载和显示
  - 相机控制
  - 光照效果

### InputManager.js
- **功能**: 输入处理管理
- **职责**:
  - 键盘事件监听
  - 输入状态管理
  - 键位映射配置
  - 输入防抖处理

## 技术特性

### 1. 模块化架构
- 核心逻辑分离，便于维护和扩展
- 单一职责原则，每个模块专注特定功能
- 事件驱动架构，模块间松耦合

### 2. Vue.js集成
- 响应式数据绑定
- 组件化开发
- 生命周期管理
- 现代化开发体验

### 3. 游戏优化
- 客户端预测减少延迟感
- 位置插值实现平滑移动
- 输入状态优化提升响应性
- 资源管理和内存清理

## 安装和运行

### 1. 安装依赖
```bash
cd vue-client
npm install
```

### 2. 启动开发服务器
```bash
npm run dev
```

### 3. 构建生产版本
```bash
npm run build
```

### 4. 预览生产版本
```bash
npm run preview
```

## 使用说明

1. **启动后端服务器**: 确保Go服务器运行在端口9001
2. **启动Vue客户端**: 运行`npm run dev`，默认端口3000
3. **输入昵称**: 首次进入会提示输入玩家昵称
4. **开始游戏**: 使用WASD键或方向键控制角色移动

## 开发说明

### 添加新功能
1. **游戏逻辑**: 在`GameManager.js`中添加状态管理
2. **渲染效果**: 在`PhaserManager.js`中添加视觉效果
3. **输入处理**: 在`InputManager.js`中添加新的输入映射
4. **UI界面**: 在`App.vue`中添加Vue组件

### 事件系统
```javascript
// 监听事件
gameManager.addEventListener('eventName', callback)

// 触发事件
gameManager.emit('eventName', data)

// 移除监听
gameManager.removeEventListener('eventName', callback)
```

### 扩展建议
- 添加音效系统
- 实现聊天功能
- 增加游戏房间管理
- 添加角色技能系统
- 实现游戏数据持久化

## 与原版对比

### 优势
- ✅ 模块化架构，代码更清晰
- ✅ Vue.js响应式数据绑定
- ✅ 现代化开发工具链
- ✅ 更好的代码组织和维护性
- ✅ 支持热重载开发
- ✅ 类型安全和错误处理

### 保持兼容
- ✅ 完全兼容原有服务器协议
- ✅ 保持相同的游戏体验
- ✅ 支持所有原有功能
- ✅ 性能优化得到保留
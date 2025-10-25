# 前后端接口文档

## 概述

本文档描述了前端Vue客户端与后端Go服务器之间的接口规范。

- **前端服务**: Vue开发服务器 `http://localhost:5173`
- **后端服务**: Go HTTP服务器 `http://localhost:9001`
- **跨域(CORS)**: 后端已配置允许前端域名的跨域请求

## 一、服务地址
- 前端开发服务器（Vite）：http://localhost:3002/
- 后端游戏服务器（HTTP/WS）：http://localhost:9001/
  - 地图接口：`/api/map`
  - 瓦片集接口：`/api/tileset`
  - WebSocket：`/ws`

> 如你的开发服务器端口不同，请以当前运行环境为准（例如 3000/3002）。

## 二、跨域（CORS）说明
服务端对带有 `Origin` 的跨域请求返回动态 CORS 头，示例：
- `Access-Control-Allow-Origin: http://localhost:3002`
- `Access-Control-Allow-Methods: GET, POST, OPTIONS`
- `Access-Control-Allow-Headers: Content-Type, Authorization`
- `Access-Control-Allow-Credentials: true`
- `Access-Control-Expose-Headers: Content-Length, Content-Type`
- `Vary: Origin`
- `Cache-Control: no-cache`

并支持预检（OPTIONS）请求，返回 200 且带完整 CORS 头。

## 三、REST API

### 1. 地图相关接口

#### 1.1 获取地图数据

**接口**: `GET /api/map`

**描述**: 获取当前活动地图的JSON数据

**请求示例**:
```bash
curl http://localhost:9001/api/map
```

**响应示例**:
```json
{
  "width": 20,
  "height": 15,
  "tilewidth": 32,
  "tileheight": 32,
  "layers": [
    {
      "name": "ground",
      "data": [1, 2, 3, ...],
      "width": 20,
      "height": 15
    }
  ]
}
```

#### 1.2 获取瓦片集资源

**接口**: `GET /api/tileset`

**描述**: 获取地图瓦片集图片资源

**请求示例**:
```bash
curl http://localhost:9001/api/tileset
```

**响应**: 返回PNG图片文件

#### 1.3 获取地图列表

**接口**: `GET /api/admin/maps`

**描述**: 获取所有已上传的地图列表

**请求示例**:
```javascript
const response = await fetch('http://localhost:9001/api/admin/maps')
const data = await response.json()
```

**响应示例**:
```json
{
  "success": true,
  "data": [
    {
      "id": "map_001",
      "name": "测试地图",
      "fileName": "test_map.json",
      "width": 20,
      "height": 15,
      "tileWidth": 32,
      "tileHeight": 32,
      "createdAt": "2024-01-01T00:00:00Z",
      "isActive": true,
      "requiredAssets": ["tileset1.png", "tileset2.png"],
      "missingAssets": []
    }
  ]
}
```

#### 1.4 上传地图文件

**接口**: `POST /api/admin/upload/map`

**描述**: 上传Tiled地图JSON文件

**请求示例**:
```javascript
const formData = new FormData()
formData.append('file', mapFile)

const response = await fetch('/api/admin/upload/map', {
  method: 'POST',
  body: formData
})
```

**响应示例**:
```json
{
  "success": true,
  "message": "地图上传成功",
  "data": {
    "id": "map_002",
    "name": "新地图",
    "fileName": "new_map.json"
  }
}
```

#### 1.5 设置活动地图

**接口**: `PUT /api/admin/maps/{id}`

**描述**: 设置指定地图为活动地图

**请求示例**:
```javascript
const response = await fetch(`/api/admin/maps/${mapId}`, {
  method: 'PUT',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({ active: true })
})
```

#### 1.6 删除地图

**接口**: `DELETE /api/admin/maps/{id}`

**描述**: 删除指定地图

**请求示例**:
```javascript
const response = await fetch(`/api/admin/maps/${mapId}`, {
  method: 'DELETE'
})
```

### 2. 资源管理接口

#### 2.1 获取资源列表

**接口**: `GET /api/admin/assets`

**描述**: 获取所有已上传的资源文件列表

**响应示例**:
```json
{
  "success": true,
  "data": [
    {
      "id": "asset_001",
      "name": "地面瓦片集",
      "fileName": "ground_tileset.png",
      "type": "tileset",
      "width": 512,
      "height": 512,
      "createdAt": "2024-01-01T00:00:00Z"
    }
  ]
}
```

#### 2.2 上传资源文件

**接口**: `POST /api/admin/upload/asset`

**描述**: 上传图片资源文件（PNG格式）

**请求示例**:
```javascript
const formData = new FormData()
formData.append('file', assetFile)

const response = await fetch('/api/admin/upload/asset', {
  method: 'POST',
  body: formData
})
```

#### 2.3 删除资源

**接口**: `DELETE /api/admin/assets/{id}`

**描述**: 删除指定资源文件

### 3. 角色管理接口

#### 3.1 获取角色列表

**接口**: `GET /api/admin/characters`

**描述**: 获取所有可用角色列表

**请求示例**:
```javascript
const response = await fetch('http://localhost:9001/api/admin/characters')
const data = await response.json()
```

**响应示例**:
```json
{
  "success": true,
  "data": [
    {
      "id": "char_001",
      "name": "勇士",
      "fileName": "warrior.png",
      "width": 192,
      "height": 256,
      "frameWidth": 64,
      "frameHeight": 64,
      "rows": 4,
      "cols": 3,
      "animations": [
        {
          "name": "walk_down",
          "startFrame": 0,
          "endFrame": 2,
          "frameRate": 8,
          "loop": true
        }
      ],
      "createdAt": "2024-01-01T00:00:00Z"
    }
  ]
}
```

#### 3.2 上传角色文件

**接口**: `POST /api/admin/upload/character`

**描述**: 上传角色精灵图文件

**请求参数**:
- `file`: 角色精灵图文件（PNG格式）
- `name`: 角色名称
- `frameWidth`: 单帧宽度
- `frameHeight`: 单帧高度
- `rows`: 行数（方向数）
- `cols`: 列数（每个方向的帧数）

**请求示例**:
```javascript
const formData = new FormData()
formData.append('file', characterFile)
formData.append('name', characterName.value)
formData.append('frameWidth', '64')
formData.append('frameHeight', '64')
formData.append('rows', '4')
formData.append('cols', '3')

const response = await fetch('/api/admin/upload/character', {
  method: 'POST',
  body: formData
})
```

### 4. 文件访问接口

#### 4.1 访问上传文件

**接口**: `GET /uploads/{type}/{filename}`

**描述**: 访问已上传的文件资源

**参数**:
- `type`: 文件类型（maps/assets/characters）
- `filename`: 文件名

**请求示例**:
```javascript
// 访问地图文件
const mapResponse = await fetch('/uploads/maps/test_map.json')
const mapData = await mapResponse.json()

// 访问资源文件
const assetUrl = '/uploads/assets/tileset.png'

// 访问角色文件
const characterUrl = '/uploads/characters/warrior.png'
```

## WebSocket API

### 1. 连接信息

**连接地址**: `ws://localhost:9001/ws`

**协议**: WebSocket

**握手策略**: 无特殊认证，直接连接

**连接示例**:
```javascript
const ws = new WebSocket('ws://localhost:9001/ws')

ws.onopen = () => {
  console.log('WebSocket连接已建立')
}

ws.onmessage = (event) => {
  const message = JSON.parse(event.data)
  console.log('收到消息:', message)
}

ws.onerror = (error) => {
  console.error('WebSocket错误:', error)
}

ws.onclose = (event) => {
  console.log('WebSocket连接已关闭:', event.code, event.reason)
}
```

### 2. 消息格式

#### 2.1 客户端上行消息

所有客户端发送的消息都遵循以下格式：
```json
{
  "type": "消息类型",
  "data": { /* 具体数据 */ }
}
```

#### 2.2 服务器下行消息

所有服务器发送的消息都遵循以下格式：
```json
{
  "type": "消息类型",
  "data": { /* 具体数据 */ }
}
```

### 3. 消息类型详解

#### 3.1 welcome（服务器 → 客户端）

**触发时机**: 客户端连接成功后立即发送

**数据结构**:
```json
{
  "type": "welcome",
  "data": {
    "id": "player_12345",
    "x": 200.0,
    "y": 200.0
  }
}
```

**字段说明**:
- `id`: 服务器分配的唯一玩家ID
- `x`, `y`: 玩家初始坐标

#### 3.2 snapshot（服务器 → 客户端）

**触发时机**: 每秒约60次，实时同步游戏状态

**数据结构**:
```json
{
  "type": "snapshot",
  "data": {
    "players": {
      "player_12345": {
        "id": "player_12345",
        "name": "玩家1",
        "characterId": "char_001",
        "x": 250.5,
        "y": 180.2,
        "hp": 100,
        "maxHp": 100
      },
      "player_67890": {
        "id": "player_67890",
        "name": "玩家2",
        "characterId": "char_002",
        "x": 300.0,
        "y": 200.0,
        "hp": 80,
        "maxHp": 100
      }
    }
  }
}
```

**字段说明**:
- `players`: 当前房间内所有玩家的状态信息
- 每个玩家包含：ID、昵称、角色ID、坐标、生命值等

#### 3.3 player_join（客户端 → 服务器）

**触发时机**: 玩家输入昵称并选择角色后发送

**数据结构**:
```json
{
  "type": "player_join",
  "data": {
    "playerName": "我的昵称",
    "roomId": "room1",
    "characterId": "char_001"
  }
}
```

**字段说明**:
- `playerName`: 玩家昵称（必填）
- `roomId`: 房间ID（必填）
- `characterId`: 选择的角色ID（必填）

**前端调用示例**:
```javascript
gameManager.sendMessage('player_join', {
  playerName: '我的昵称',
  roomId: 'room1',
  characterId: 'char_001'
})
```

#### 3.4 player_join_ack（服务器 → 客户端）

**触发时机**: 服务器处理玩家加入请求后返回

**数据结构**:
```json
{
  "type": "player_join_ack",
  "data": {
    "success": true,
    "playerId": "player_12345",
    "roomId": "room1"
  }
}
```

**字段说明**:
- `success`: 是否成功加入游戏
- `playerId`: 玩家ID（成功时返回）
- `roomId`: 房间ID

#### 3.5 input（客户端 → 服务器）

**触发时机**: 玩家按键状态变化时发送

**数据结构**:
```json
{
  "type": "input",
  "data": {
    "up": false,
    "down": true,
    "left": false,
    "right": false
  }
}
```

**字段说明**: 四个方向键的按下状态（布尔值）

**前端调用示例**:
```javascript
// 在InputManager中自动调用
gameManager.updateInput('down', true)  // 按下下键
gameManager.updateInput('down', false) // 释放下键
```

#### 3.6 chat（客户端 → 服务器）

**触发时机**: 玩家发送聊天消息时

**数据结构**:
```json
{
  "type": "chat",
  "data": {
    "message": "Hello, world!"
  }
}
```

**字段说明**:
- `message`: 聊天消息内容

**前端调用示例**:
```javascript
gameManager.sendChatMessage('Hello, world!')
```

#### 3.7 chat_message（服务器 → 客户端）

**触发时机**: 房间内有玩家发送聊天消息时广播给所有玩家

**数据结构**:
```json
{
  "type": "chat_message",
  "data": {
    "playerId": "player_12345",
    "playerName": "玩家1",
    "message": "Hello, world!",
    "timestamp": "2024-01-01T12:00:00Z",
    "roomId": "room1"
  }
}
```

**字段说明**:
- `playerId`: 发送消息的玩家ID
- `playerName`: 发送消息的玩家昵称
- `message`: 消息内容
- `timestamp`: 消息发送时间
- `roomId`: 房间ID

## 五、客户端调用流程（当前实现）
- 组件挂载时启动初始化：创建 GameManager → 检查服务器 `/api/map` → 成功后连接 WebSocket → 初始化 Phaser → 显示昵称输入框 → 加入游戏。
- 服务可用性检查：`fetch('http://localhost:9001/api/map', { method: 'GET', mode: 'cors' })`；失败时再尝试简单 `fetch`。
- WebSocket 连接成功后：
  - 收到 `welcome` 设置玩家初始坐标
  - 持续收到 `snapshot` 更新；本地进行插值与预测以平滑移动
  - 输入变化时发送 `input` 消息

## 六、错误与重试行为
- WebSocket 非正常关闭（非 1000/1001），客户端会在最大重试次数内尝试重连。
- 正常关闭原因如“页面关闭”（beforeunload 触发）是预期行为。
- 服务端对写入采用每连接互斥锁，避免并发写冲突导致断开。

## 七、自测与联调示例
- 检查 REST 响应头（模拟浏览器来源）：
```bash
curl -s -D - -H "Origin: http://localhost:3002" http://localhost:9001/api/map -o /dev/null
```
- 预检请求：
```bash
curl -i -X OPTIONS -H "Origin: http://localhost:3002" http://localhost:9001/api/map
```
- 浏览器端 Fetch：
```js
fetch('http://localhost:9001/api/map', { method: 'GET', mode: 'cors' })
```
- WebSocket 连接：
```js
const ws = new WebSocket('ws://localhost:9001/ws')
ws.onmessage = (evt) => console.log(JSON.parse(evt.data))
ws.onopen = () => ws.send(JSON.stringify({ type: 'player_join', data: { playerName: 'Alice', roomId: 'room1' } }))
```

## 八、常见问题排查（CORS/缓存）
- 出现跨域错误时：
  - 硬刷新页面（Mac: Cmd+Shift+R / Win: Ctrl+Shift+R）
  - DevTools Network 勾选“Disable cache”后刷新
  - 用隐身模式打开前端页面再试
  - 等待 1-2 分钟（浏览器可能缓存预检结果）
- 服务端已返回 `Vary: Origin` 与 `Cache-Control: no-cache`，降低缓存影响。

## 九、开发与部署指南

### 1. 本地开发环境搭建

**环境要求**:
- Go 1.19+
- Node.js 16+
- 现代浏览器（Chrome 90+, Firefox 88+, Safari 14+）

**启动步骤**:
```bash
# 1. 启动后端服务
cd server
go mod tidy  # 安装依赖
go run main.go
# 后端服务启动在 http://localhost:9001

# 2. 启动前端服务
cd vue-client
npm install  # 安装依赖
npm run dev
# 前端服务启动在 http://localhost:5173
```

### 2. 生产环境部署

**后端部署**:
```bash
# 编译Go程序
go build -o game-server main.go

# 运行服务器
./game-server
```

**前端部署**:
```bash
# 构建生产版本
npm run build

# 部署dist目录到Web服务器
# 或使用nginx等反向代理
```

### 3. 管理员功能使用

**访问管理面板**:
- 地址: `http://localhost:5173/admin`
- 功能: 地图管理、资源管理、角色管理

**上传资源文件**:
1. **地图文件**: 支持Tiled编辑器导出的JSON格式
2. **资源文件**: 支持PNG格式的瓦片集图片
3. **角色文件**: 支持PNG格式的精灵图，需配置帧参数

## 十、项目架构说明

### 1. 后端架构

**核心组件**:
- **WebSocket服务**: 处理实时通信
- **HTTP服务**: 提供REST API和文件服务
- **游戏状态管理**: 权威服务器模式
- **房间系统**: 支持多房间隔离
- **文件管理**: 地图、资源、角色文件上传和管理

**数据结构**:
```go
type Game struct {
    mu       sync.Mutex
    players  map[string]*Player
    clients  map[string]*Client
    mapData  *TiledMap
    walkData []int
    roomID   string
}

type Player struct {
    ID          string
    Name        string
    CharacterID string
    X, Y        float64
    HP, MaxHP   int
    Inputs      Inputs
    Speed       float64
}
```

### 2. 前端架构

**核心模块**:
- **GameManager**: 游戏状态和网络通信管理
- **PhaserManager**: 渲染引擎和场景管理
- **InputManager**: 用户输入处理
- **Vue组件**: UI界面和用户交互

**状态管理**:
```javascript
// GameManager中的游戏状态
this.gameState = {
  player: { id, name, x, y, characterId },
  otherPlayers: {},
  camera: { x, y },
  connected: false,
  roomId: 'room1',
  lighting: { mode, ambientColor, playerLight }
}
```

### 3. 通信协议

**消息流向**:
```
客户端输入 → InputManager → GameManager → WebSocket → 服务器
服务器状态 → WebSocket → GameManager → PhaserManager → 渲染更新
```

**同步机制**:
- 客户端预测: 本地立即响应输入
- 服务器权威: 以服务器状态为准
- 插值平滑: 减少网络延迟造成的卡顿

## 十一、扩展开发指南

### 1. 添加新的游戏功能

**添加新的WebSocket消息类型**:
1. 在后端定义消息结构体
2. 在`handleWebSocketMessage`中添加处理逻辑
3. 在前端`GameManager`中添加发送和接收方法
4. 更新文档中的消息类型说明

**示例 - 添加技能系统**:
```go
// 后端: 定义技能消息
type SkillData struct {
    SkillID string `json:"skillId"`
    TargetX float64 `json:"targetX"`
    TargetY float64 `json:"targetY"`
}

// 前端: 发送技能消息
gameManager.sendMessage('use_skill', {
  skillId: 'fireball',
  targetX: 300,
  targetY: 200
})
```

### 2. 自定义地图和角色

**创建自定义地图**:
1. 使用Tiled地图编辑器创建地图
2. 导出为JSON格式
3. 通过管理面板上传地图文件
4. 上传对应的瓦片集图片

**创建自定义角色**:
1. 准备角色精灵图（PNG格式）
2. 确定帧参数（宽度、高度、行数、列数）
3. 通过管理面板上传角色文件
4. 配置动画参数

### 3. 性能优化建议

**后端优化**:
- 使用对象池减少GC压力
- 优化消息序列化性能
- 实现玩家视野裁剪
- 添加服务器集群支持

**前端优化**:
- 使用Phaser的对象池
- 实现LOD（细节层次）系统
- 优化资源加载策略
- 添加性能监控

## 十二、常见问题解答

### Q: 如何添加新的角色动画？
A: 在上传角色时配置animations数组，包含动画名称、起始帧、结束帧、帧率等参数。

### Q: 如何实现房间密码功能？
A: 在player_join消息中添加password字段，服务器端验证密码后允许加入。

### Q: 如何支持更多玩家？
A: 优化网络协议，实现玩家视野裁剪，只同步可见范围内的玩家状态。

### Q: 如何添加音效？
A: 在PhaserManager中使用Phaser的音频API，根据游戏事件播放对应音效。

### Q: 如何实现移动端支持？
A: 添加触摸控制，优化UI布局，使用响应式设计适配不同屏幕尺寸。

## 十三、文件位置与版本信息

### 主要文件位置
- **后端主文件**: `server/main.go`
- **前端主页面**: `vue-client/src/page/GamePage.vue`
- **游戏管理器**: `vue-client/src/core/GameManager.js`
- **渲染管理器**: `vue-client/src/core/PhaserManager.js`
- **输入管理器**: `vue-client/src/core/InputManager.js`
- **管理面板**: `vue-client/src/components/AdminPanel.vue`

### 配置文件
- **前端构建配置**: `vue-client/vite.config.js`
- **前端依赖**: `vue-client/package.json`
- **后端模块**: `server/go.mod`

### 版本信息
- **文档版本**: v2.0
- **最后更新**: 2024年1月
- **兼容性**: Go 1.19+, Node.js 16+, Vue 3.x, Phaser 3.x

---

**注意**: 本文档基于当前代码实现编写，如有接口变更请及时更新文档。如需技术支持或功能扩展，请参考源代码注释或联系开发团队。
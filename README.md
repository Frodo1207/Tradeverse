# 多人在线游戏 (Multi-Player Online Game)

一个基于 Vue.js 前端和 Go 后端的实时多人在线游戏项目。

## 功能特性

- 🎮 实时多人游戏体验
- 🗺️ 支持自定义地图和瓦片集
- 👤 角色系统和精灵动画
- 🔧 管理面板用于地图和角色管理
- 🌐 WebSocket 实时通信
- 📱 响应式 Web 界面

## 技术栈

### 前端
- Vue.js 3
- Phaser.js (游戏引擎)
- Vite (构建工具)
- WebSocket 客户端

### 后端
- Go (Golang)
- WebSocket 服务器
- 文件上传处理
- RESTful API

## 项目结构

```
├── vue-client/          # Vue.js 前端项目
│   ├── src/
│   │   ├── core/        # 游戏核心逻辑
│   │   ├── components/  # Vue 组件
│   │   ├── pages/       # 页面组件
│   │   └── router/      # 路由配置
│   └── package.json
├── server/              # Go 后端服务器
│   └── main.go
├── uploads/             # 上传的资源文件
│   ├── maps/           # 地图文件
│   ├── characters/     # 角色精灵
│   └── assets/         # 游戏资源
└── README.md
```

## 快速开始

### 前置要求

- Node.js (v16+)
- Go (v1.19+)
- 现代浏览器支持 WebSocket

### 安装和运行

1. **克隆项目**
   ```bash
   git clone <repository-url>
   cd <project-directory>
   ```

2. **启动后端服务器**
   ```bash
   go run server/main.go
   ```
   服务器将在 `http://localhost:9001` 启动

3. **启动前端开发服务器**
   ```bash
   cd vue-client
   npm install
   npm run dev
   ```
   前端将在 `http://localhost:3003` 启动

4. **访问游戏**
   - 游戏页面: `http://localhost:3003/`
   - 管理面板: `http://localhost:3003/admin`

## 游戏特性

### 实时多人游戏
- 支持多个玩家同时在线
- 实时位置同步
- 角色动画和移动

### 地图系统
- 支持 Tiled 地图编辑器格式 (.tmj)
- 自定义瓦片集和纹理
- 碰撞检测

### 角色系统
- 自定义角色精灵
- 动画支持 (idle, walk)
- 角色选择和管理

### 管理功能
- 地图上传和管理
- 角色精灵上传
- 游戏资源管理

## API 接口

### WebSocket 消息
- `welcome` - 玩家加入游戏
- `snapshot` - 游戏状态快照
- `move` - 玩家移动
- `join` - 加入房间
- `leave` - 离开房间

### HTTP API
- `GET /api/admin/characters` - 获取角色列表
- `POST /api/admin/upload-character` - 上传角色
- `POST /api/admin/upload-map` - 上传地图
- `POST /api/admin/upload-asset` - 上传资源

## 开发说明

### 日志优化
项目已优化日志输出，减少开发环境的日志噪音：
- 快照日志已节流处理
- 动画日志仅在必要时输出
- 网络连接日志降级为 debug 级别

### 跨域处理
- 前端通过 Vite 代理解决跨域问题
- 后端设置了适当的 CORS 头

## 贡献

欢迎提交 Issue 和 Pull Request！

## 许可证

MIT License
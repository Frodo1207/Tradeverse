# 本地多人游戏主项目说明

本项目包含一个基于 Go 的权威游戏服务器与一个基于 Vue + Phaser 的前端客户端，并附带若干测试页面。本文档介绍项目结构、运行方式、调试与常见问题。

## 项目结构
- server/：Go 游戏服务器入口（main.go）
- vue-client/：前端源码（Vite + Vue + Phaser）
- test/：根目录下的示例/测试页面（client.html、client-authoritative.html、game.js、index.html、test-ws.html）
- map1.tmj：Tiled 地图文件（服务器读取）
- t.png：地图瓦片图片（服务器与前端使用）
- API.md：后端与 WebSocket 接口文档

说明：服务器代码通过相对路径读取 `../map1.tmj` 与 `../t.png`，因此它们仍保留在项目根目录。

## 运行环境
- Go >= 1.20（建议 1.21+）
- Node.js >= 16（建议 18+）
- npm 或 pnpm

## 启动后端（Go 服务器）
```bash
cd server
# 如需：go mod tidy
go run main.go
# 默认监听 http://localhost:9001/
```
服务器启动后将输出：HTTP 端口、API 与 WebSocket 地址等信息。

## 启动前端（Vite 开发服务器）
```bash
cd vue-client
npm install
npm run dev
# 打开终端输出的本地地址（例如 http://localhost:3002/）
```
前端会在挂载时探测服务端 `/api/map`，成功后再连接 `ws://localhost:9001/ws`。

## 测试页面（可选）
根目录已将测试/示例文件迁移到 `test/`。

本地打开方式示例（Python 简易服务器）：
```bash
cd /Users/vensonheyuhao/Desktop/Code/run
python3 -m http.server 8082
# 在浏览器访问 http://localhost:8082/test/index.html 等
```

## API 文档
详细接口与消息格式请参见 `API.md`。

## 跨域（CORS）与缓存
- 服务端对带有 Origin 的跨域请求返回动态 CORS 头：
  - Access-Control-Allow-Origin（动态匹配来源）
  - Access-Control-Allow-Methods: GET, POST, OPTIONS
  - Access-Control-Allow-Headers: Content-Type, Authorization
  - Access-Control-Allow-Credentials: true
  - Vary: Origin
  - Cache-Control: no-cache
- 支持预检（OPTIONS）请求。
- 出现跨域错误时，可尝试硬刷新、禁用缓存、隐身模式或等待浏览器缓存过期。

## 常见问题
- 端口占用：如 9001/3002 已被占用，请关闭占用进程或修改端口配置。
- 跨域失败：确认服务器已启动并返回正确的 CORS 响应头（可用 curl 模拟 Origin）。
- WebSocket 断开：浏览器关闭页面会触发正常断开；若非正常断开，客户端会尝试重连。

## 代码位置索引
- 服务端：server/main.go
- 前端入口：vue-client/src/main.js、vue-client/src/App.vue
- 资源：map1.tmj、t.png
- 测试页面：test/

如需调整服务器端口或前端代理、生成线上部署说明、或将文档合并到 README，请告知具体需求。
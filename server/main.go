package main

import (
    "encoding/json"
    "fmt"
    "image"
    _ "image/png"
    "io"
    "io/ioutil"
    "log"
    "math/rand"
    "net/http"
    "os"
    "path/filepath"
    "strconv"
    "strings"
    "sync"
    "time"

    "github.com/gorilla/websocket"
)

// --- 权威服务器架构 - 基于mmodemo ---

type Inputs struct {
    Up    bool `json:"up"`
    Down  bool `json:"down"`
    Left  bool `json:"left"`
    Right bool `json:"right"`
}

type Player struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	CharacterID string  `json:"characterId"`
	X           float64 `json:"x"`
	Y           float64 `json:"y"`
	HP          int     `json:"hp"`
	MaxHP       int     `json:"maxHp"`
	Inputs      Inputs  `json:"-"`
	Speed       float64 `json:"-"`
}

type Client struct {
    ID   string
    Conn *websocket.Conn
    mu   sync.Mutex // <--- 每个连接的写锁，防止并发写
}

// 地图数据结构
type TiledMap struct {
	Width      int     `json:"width"`
	Height     int     `json:"height"`
	TileWidth  int     `json:"tilewidth"`
	TileHeight int     `json:"tileheight"`
	Layers     []Layer `json:"layers"`
}

type Layer struct {
	Name   string `json:"name"`
	Data   []int  `json:"data"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
}

type Game struct {
	mu       sync.Mutex
	players  map[string]*Player
	clients  map[string]*Client
	idSeq    int
	mapData  *TiledMap
	walkData []int // walk层的碰撞数据
	roomID   string
}

var upgrader = websocket.Upgrader{
    ReadBufferSize:  1024,
    WriteBufferSize: 1024,
    CheckOrigin: func(r *http.Request) bool {
        return true // 允许所有来源的WebSocket连接
    },
}

// 添加一个通用的CORS设置函数，动态允许请求来源
func setCORS(w http.ResponseWriter, r *http.Request) {
    origin := r.Header.Get("Origin")
    if origin != "" {
        // 当存在Origin时，返回具体来源并允许携带凭证
        w.Header().Set("Access-Control-Allow-Origin", origin)
        w.Header().Set("Access-Control-Allow-Credentials", "true")
    } else {
        // 无Origin时（如curl），允许所有来源
        w.Header().Set("Access-Control-Allow-Origin", "*")
    }
    w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
    w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
    w.Header().Set("Access-Control-Expose-Headers", "Content-Length, Content-Type")
}

// 权威服务器消息协议 - 简化版
type ClientMessage struct {
    Type string          `json:"type"`
    Data json.RawMessage `json:"data"`
}

// 客户端只发送输入状态
type InputData struct {
    Up    bool `json:"up"`
    Down  bool `json:"down"`
    Left  bool `json:"left"`
    Right bool `json:"right"`
}

// 保留加入游戏的消息
type JoinData struct {
	PlayerName  string `json:"playerName"`
	RoomID      string `json:"roomId"`
	CharacterID string `json:"characterId"`
}

type ChatData struct {
	Message string `json:"message"`
}

type ChatMessage struct {
	PlayerID   string    `json:"playerId"`
	PlayerName string    `json:"playerName"`
	Message    string    `json:"message"`
	Timestamp  time.Time `json:"timestamp"`
	RoomID     string    `json:"roomId"`
}

// 权威服务器输出消息
type ServerMessage struct {
    Type string      `json:"type"`
    Data interface{} `json:"data"`
}

// 欢迎消息 - 连接时立即发送
type WelcomeData struct {
    ID string `json:"id"`
    X  float64 `json:"x"`
    Y  float64 `json:"y"`
}

// 游戏快照 - 包含所有玩家的权威位置
type SnapshotData struct {
    Players map[string]Player `json:"players"`
}

// 保留加入确认消息用于兼容
type PlayerJoinAck struct {
    Success  bool   `json:"success"`
    PlayerID string `json:"playerId"`
    RoomID   string `json:"roomId"`
}

type GameState struct {
    Players map[string]Player `json:"players"`
}

// 管理后台相关结构
type MapInfo struct {
	ID              string       `json:"id"`
	Name            string       `json:"name"`
	FileName        string       `json:"fileName"`
	Width           int          `json:"width"`
	Height          int          `json:"height"`
	TileWidth       int          `json:"tileWidth"`
	TileHeight      int          `json:"tileHeight"`
	CreatedAt       time.Time    `json:"createdAt"`
	IsActive        bool         `json:"isActive"`
	RequiredAssets  []string     `json:"requiredAssets"`  // 地图需要的素材文件列表
	MissingAssets   []string     `json:"missingAssets"`   // 缺失的素材文件列表
}

type AssetInfo struct {
    ID        string    `json:"id"`
    Name      string    `json:"name"`
    FileName  string    `json:"fileName"`
    Type      string    `json:"type"` // "tileset", "sprite", etc.
    Width     int       `json:"width"`
    Height    int       `json:"height"`
    CreatedAt time.Time `json:"createdAt"`
}

// 人物精灵图动画配置
type AnimationConfig struct {
    Name      string `json:"name"`      // 动画名称，如 "walk_up", "idle_down"
    StartFrame int   `json:"startFrame"` // 起始帧
    EndFrame   int   `json:"endFrame"`   // 结束帧
    FrameRate  int   `json:"frameRate"`  // 帧率 (fps)
    Loop       bool  `json:"loop"`       // 是否循环
}

// 人物精灵图信息
type CharacterInfo struct {
    ID          string            `json:"id"`
    Name        string            `json:"name"`
    FileName    string            `json:"fileName"`
    Width       int               `json:"width"`       // 精灵图总宽度
    Height      int               `json:"height"`      // 精灵图总高度
    FrameWidth  int               `json:"frameWidth"`  // 单帧宽度
    FrameHeight int               `json:"frameHeight"` // 单帧高度
    Rows        int               `json:"rows"`        // 行数 (方向数)
    Cols        int               `json:"cols"`        // 列数 (每个方向的帧数)
    Animations  []AnimationConfig `json:"animations"`  // 动画配置列表
    CreatedAt   time.Time         `json:"createdAt"`
}

type AdminResponse struct {
    Success bool        `json:"success"`
    Message string      `json:"message"`
    Data    interface{} `json:"data,omitempty"`
}

// 全局存储
var (
    mapStorage       = make(map[string]*MapInfo)
    assetStorage     = make(map[string]*AssetInfo)
    characterStorage = make(map[string]*CharacterInfo)
    storageMutex     = sync.RWMutex{}
    uploadDir        = "uploads"
    mapsDir          = filepath.Join(uploadDir, "maps")
    assetsDir        = filepath.Join(uploadDir, "assets")
    charactersDir    = filepath.Join(uploadDir, "characters")
)

// 解决不同工作目录下的资源路径问题：返回第一个存在的候选路径
func resolvePath(candidates ...string) string {
    for _, p := range candidates {
        if _, err := os.Stat(p); err == nil {
            return p
        }
    }
    // 如果都不存在，返回第一个作为默认（ServeFile会返回404）
    return candidates[0]
}

// 加载地图数据
func loadMapData() (*TiledMap, []int, error) {
    // 支持从 server/ 或项目根目录运行
    mapPath := resolvePath("../map1.tmj", "map1.tmj")
    data, err := ioutil.ReadFile(mapPath)
    if err != nil {
        return nil, nil, err
    }

    var tiledMap TiledMap
    err = json.Unmarshal(data, &tiledMap)
    if err != nil {
        return nil, nil, err
    }

    // 查找walk层
    var walkData []int
    for _, layer := range tiledMap.Layers {
        if layer.Name == "walk" {
            walkData = layer.Data
            break
        }
    }

    return &tiledMap, walkData, nil
}

// 检查位置是否可行走
func (g *Game) canMoveToPosition(x, y float64) bool {
	if g.mapData == nil || g.walkData == nil {
		return true // 如果没有地图数据，允许移动
	}

	// 转换世界坐标到瓦片坐标
	tileX := int(x) / g.mapData.TileWidth
	tileY := int(y) / g.mapData.TileHeight

	// 边界检查
	if tileX < 0 || tileX >= g.mapData.Width || tileY < 0 || tileY >= g.mapData.Height {
		return false
	}

	// 检查walk层数据
	index := tileY*g.mapData.Width + tileX
	if index >= 0 && index < len(g.walkData) {
		return g.walkData[index] != 0 // 非0值表示可行走
	}

	return false
}

// 房间管理（包级全局）
var roomsMu sync.RWMutex
var rooms = make(map[string]*Game)

// 默认地图数据，供新房间复用
var defaultMapData *TiledMap
var defaultWalkData []int

// 按需创建或获取房间
func getOrCreateRoom(roomId string) *Game {
    roomsMu.Lock()
    defer roomsMu.Unlock()
    if g, ok := rooms[roomId]; ok {
        return g
    }
    g := &Game{
        players:  make(map[string]*Player),
        clients:  make(map[string]*Client),
        mapData:  defaultMapData,
        walkData: defaultWalkData,
        roomID:   roomId,
    }
    rooms[roomId] = g
    // 为该房间启动独立的游戏循环
    go gameLoop(g)
    log.Printf("房间 %s 已创建并启动游戏循环", roomId)
    return g
}

func main() {
    // 创建上传目录
    initUploadDirs()
    
    // 加载地图数据
    mapData, walkData, err := loadMapData()
    if err != nil {
        log.Printf("警告：无法加载地图数据: %v，将使用简单边界检查", err)
    }

    // 保存为默认地图供各房间复用
    defaultMapData = mapData
    defaultWalkData = walkData

    if mapData != nil {
        log.Printf("地图数据加载成功: %dx%d 瓦片，瓦片大小: %dx%d", mapData.Width, mapData.Height, mapData.TileWidth, mapData.TileHeight)
    }

    // 启动默认房间并注册WebSocket端点
    getOrCreateRoom("room1")
    http.HandleFunc("/ws", handleWS)

    // Map and tileset endpoints to match client expectations
    http.HandleFunc("/api/map", func(w http.ResponseWriter, r *http.Request) {
        // 统一CORS
        setCORS(w, r)
        // 让缓存/代理根据Origin区分响应
        w.Header().Set("Vary", "Origin")
        // 避免缓存导致的304在某些环境下丢失CORS头
        w.Header().Set("Cache-Control", "no-cache")
        log.Printf("/api/map 请求: method=%s origin=%s", r.Method, r.Header.Get("Origin"))
        if r.Method == "OPTIONS" {
            w.WriteHeader(http.StatusOK)
            return
        }
        // 明确声明类型为JSON（某些浏览器在跨域时更严格）
        w.Header().Set("Content-Type", "application/json")
        // 兼容不同工作目录
        mapPath := resolvePath("../map1.tmj", "map1.tmj")
        http.ServeFile(w, r, mapPath)
    })

    http.HandleFunc("/api/tileset", func(w http.ResponseWriter, r *http.Request) {
        // 统一CORS
        setCORS(w, r)
        // 让缓存/代理根据Origin区分响应
        w.Header().Set("Vary", "Origin")
        w.Header().Set("Cache-Control", "no-cache")
        log.Printf("/api/tileset 请求: method=%s origin=%s", r.Method, r.Header.Get("Origin"))
        if r.Method == "OPTIONS" {
            w.WriteHeader(http.StatusOK)
            return
        }
        // 兼容不同工作目录
        tilesetPath := resolvePath("../t.png", "t.png")
        http.ServeFile(w, r, tilesetPath)
    })

    // Serve client.html for convenience
    http.HandleFunc("/client.html", func(w http.ResponseWriter, r *http.Request) {
        http.ServeFile(w, r, "../client.html")
    })

    // Static root for other assets
    http.Handle("/", http.FileServer(http.Dir("..")))

    // 管理后台API
    http.HandleFunc("/admin/", handleAdminPanel)
    http.HandleFunc("/api/admin/maps", handleMapsAPI)
    http.HandleFunc("/api/admin/assets", handleAssetsAPI)
    http.HandleFunc("/api/admin/characters", handleCharactersAPI)
    http.HandleFunc("/api/admin/upload/map", handleMapUpload)
    http.HandleFunc("/api/admin/upload/asset", handleAssetUpload)
    http.HandleFunc("/api/admin/upload/character", handleCharacterUpload)
    http.HandleFunc("/api/admin/maps/", handleMapDetail)
    http.HandleFunc("/api/admin/assets/", handleAssetDetail)
    http.HandleFunc("/api/admin/characters/", handleCharacterDetail)
    http.HandleFunc("/uploads/", handleUploads)

    log.Println("服务器启动在端口 :9001")
    log.Println("地图API: http://localhost:9001/api/map")
    log.Println("瓦片集: http://localhost:9001/api/tileset")
    log.Println("WebSocket: ws://localhost:9001/ws?room=room1")
    log.Println("前端页面: http://localhost:9001/client.html")
    log.Println("管理后台: http://localhost:9001/admin/")
    log.Fatal(http.ListenAndServe(":9001", nil))
}

func handleWS(w http.ResponseWriter, r *http.Request) {
    log.Printf("收到WebSocket连接请求，来自: %s", r.RemoteAddr)
    roomId := r.URL.Query().Get("room")
    if roomId == "" {
        roomId = "room1"
    }
    game := getOrCreateRoom(roomId)

    conn, err := upgrader.Upgrade(w, r, nil)
    if err != nil {
        log.Printf("WebSocket升级失败: %v\n", err)
        return
    }

    // 权威服务器模式：立即分配ID和位置
    game.mu.Lock()
    game.idSeq++
    id := "p" + strconv.Itoa(game.idSeq)
    
    // 寻找有效的出生点
    var spawnX, spawnY float64 = 400, 300 // 默认位置
    if game.mapData != nil && game.walkData != nil {
        // 在地图中寻找可行走的位置
        for attempts := 0; attempts < 100; attempts++ {
            testX := rand.Float64() * float64(game.mapData.Width * game.mapData.TileWidth)
            testY := rand.Float64() * float64(game.mapData.Height * game.mapData.TileHeight)
            if game.canMoveToPosition(testX, testY) {
                spawnX = testX
                spawnY = testY
                break
            }
        }
    }
    
    player := &Player{
        ID:     id,
        Name:   "", // 空名称，等待客户端发送player_join消息
        X:      spawnX,
        Y:      spawnY,
        HP:     100,
        MaxHP:  100,
        Speed:  160.0, // 像素/秒
    }
    client := &Client{ID: id, Conn: conn}
    game.players[id] = player
    game.clients[id] = client
    game.mu.Unlock()
    
    log.Printf("客户端 %s 已连接到房间 %s，位置: (%.1f, %.1f)，等待player_join消息", id, roomId, player.X, player.Y)

    // 立即发送欢迎消息
    welcomeMsg := ServerMessage{
        Type: "welcome",
        Data: WelcomeData{ID: id, X: player.X, Y: player.Y},
    }
    safeWriteJSON(client, welcomeMsg)

    // 启动读取循环
    go readClientLoop(game, client)
}

func readClientLoop(game *Game, client *Client) {
    defer func() {
        client.Conn.Close()
        
        // 从当前房间清理玩家
        game.mu.Lock()
        delete(game.clients, client.ID)
        delete(game.players, client.ID)
        game.mu.Unlock()
        
        // 全局清理：从所有房间中清理该玩家（防止房间切换时的残留）
        roomsMu.RLock()
        for roomID, room := range rooms {
            if room != game { // 避免重复清理当前房间
                room.mu.Lock()
                if _, exists := room.players[client.ID]; exists {
                    delete(room.clients, client.ID)
                    delete(room.players, client.ID)
                    log.Printf("从房间 %s 中清理残留玩家 %s", roomID, client.ID)
                }
                room.mu.Unlock()
            }
        }
        roomsMu.RUnlock()
        
        log.Printf("客户端 %s 已断开连接并从所有房间清理", client.ID)
    }()

    for {
        _, msgBytes, err := client.Conn.ReadMessage()
        if err != nil {
            log.Println("读取WebSocket消息失败:", err)
            return
        }
        var cm ClientMessage
        if err := json.Unmarshal(msgBytes, &cm); err != nil {
            log.Println("解析消息失败:", err)
            continue
        }
        
        switch cm.Type {
        case "input":
            // 权威服务器模式：只接收输入状态
            var inputData InputData
            if err := json.Unmarshal(cm.Data, &inputData); err != nil {
                log.Println("解析输入数据失败:", err)
                continue
            }
            
            // 更新玩家输入状态（移除调试日志以减少输出）
            
            game.mu.Lock()
            if player, ok := game.players[client.ID]; ok {
                // 更新玩家输入状态
                player.Inputs = Inputs{
                    Up:    inputData.Up,
                    Down:  inputData.Down,
                    Left:  inputData.Left,
                    Right: inputData.Right,
                }
            }
            game.mu.Unlock()
            
        case "player_join":
            // 保留兼容性：允许客户端设置昵称和人物ID
            var jd JoinData
            if err := json.Unmarshal(cm.Data, &jd); err == nil {
                game.mu.Lock()
                if player, ok := game.players[client.ID]; ok {
                    if jd.PlayerName != "" {
                        player.Name = jd.PlayerName
                    }
                    if jd.CharacterID != "" {
                        player.CharacterID = jd.CharacterID
                        log.Printf("玩家 %s (%s) 选择了人物: %s", player.ID, player.Name, player.CharacterID)
                    }
                    // 发送确认消息（优先使用客户端传来的roomId，若无则返回当前房间ID）
                    ack := ServerMessage{
                        Type: "player_join",
                        Data: PlayerJoinAck{
                            Success:  true,
                            PlayerID: player.ID,
                            RoomID:   jd.RoomID,
                        },
                    }
                    if jd.RoomID == "" {
                        ack = ServerMessage{
                            Type: "player_join",
                            Data: PlayerJoinAck{
                                Success:  true,
                                PlayerID: player.ID,
                                RoomID:   game.roomID,
                            },
                        }
                    }
                    safeWriteJSON(client, ack)
                }
                game.mu.Unlock()
            }
            
        case "chat":
            // 处理聊天消息
            var chatData ChatData
            if err := json.Unmarshal(cm.Data, &chatData); err != nil {
                log.Println("解析聊天数据失败:", err)
                continue
            }
            
            game.mu.Lock()
            if player, ok := game.players[client.ID]; ok {
                // 创建聊天消息
                chatMsg := ChatMessage{
                    PlayerID:   player.ID,
                    PlayerName: player.Name,
                    Message:    chatData.Message,
                    Timestamp:  time.Now(),
                    RoomID:     game.roomID,
                }
                
                // 广播聊天消息给房间内所有玩家
                serverMsg := ServerMessage{
                    Type: "chat",
                    Data: chatMsg,
                }
                
                // 广播给房间内所有客户端
                for _, c := range game.clients {
                    safeWriteJSON(c, serverMsg)
                }
            }
            game.mu.Unlock()
            
        default:
            // 忽略未知消息类型
            log.Printf("收到未知消息类型: %s", cm.Type)
        }
    }
}

func gameLoop(game *Game) {
    // 权威服务器游戏循环：33ms ≈ 30Hz，提高更新频率减少卡顿
    ticker := time.NewTicker(33 * time.Millisecond)
    defer ticker.Stop()
    
    lastTime := time.Now()
    
    for range ticker.C {
        currentTime := time.Now()
        deltaTime := currentTime.Sub(lastTime).Seconds()
        lastTime = currentTime
        
        // 在服务器端计算所有玩家的移动
        game.mu.Lock()
        for _, player := range game.players {
            // 根据输入状态计算移动
            var dx, dy float64
            if player.Inputs.Left {
                dx -= 1
            }
            if player.Inputs.Right {
                dx += 1
            }
            if player.Inputs.Up {
                dy -= 1
            }
            if player.Inputs.Down {
                dy += 1
            }
            
            // 标准化对角线移动
            if dx != 0 && dy != 0 {
                dx *= 0.707 // 1/sqrt(2)
                dy *= 0.707
            }
            
            // 计算新位置
            newX := player.X + dx * player.Speed * deltaTime
            newY := player.Y + dy * player.Speed * deltaTime
            
            // 碰撞检测：分别检查X和Y方向的移动
            if dx != 0 {
                // 检查X方向移动
                if game.canMoveToPosition(newX, player.Y) {
                    player.X = newX
                }
            }
            if dy != 0 {
                // 检查Y方向移动
                if game.canMoveToPosition(player.X, newY) {
                    player.Y = newY
                }
            }
            
            // 如果没有地图数据，使用简单边界检查
            if game.mapData == nil {
                if player.X < 16 {
                    player.X = 16
                } else if player.X > 784 {
                    player.X = 784
                }
                if player.Y < 16 {
                    player.Y = 16
                } else if player.Y > 584 {
                    player.Y = 584
                }
            }
        }
        game.mu.Unlock()
        
        // 广播游戏快照给所有客户端（只包含已设置名称的玩家）
        snapshot := SnapshotData{Players: make(map[string]Player)}
        game.mu.Lock()
        for id, player := range game.players {
            // 只包含已设置名称的玩家
            if player.Name != "" {
                snapshot.Players[id] = *player
            }
        }
        game.mu.Unlock()
        
        if len(snapshot.Players) > 0 {
            msg := ServerMessage{Type: "snapshot", Data: snapshot}
            broadcast(game, msg, noExclude())
            
            // 快照发送成功（移除调试日志）
        }
    }
}

// currentGameState函数已移除，现在使用snapshot消息

// safeWriteJSON wraps a client's WriteJSON with a per-client mutex and logs errors
func safeWriteJSON(c *Client, msg ServerMessage) {
    c.mu.Lock()
    defer c.mu.Unlock()
    if err := c.Conn.WriteJSON(msg); err != nil {
        log.Printf("写消息到客户端 %s 出错: %v\n", c.ID, err)
        // 尝试安全关闭并让主循环/其他处清理连接
        c.Conn.Close()
    }
}

// broadcast helpers
func broadcast(game *Game, msg ServerMessage, exclude func(id string) bool) {
    game.mu.Lock()
    clients := make([]*Client, 0, len(game.clients))
    for _, c := range game.clients {
        clients = append(clients, c)
    }
    game.mu.Unlock()

    for _, c := range clients {
        if exclude != nil && exclude(c.ID) {
            continue
        }
        // 使用 per-client safe 写入，避免并发写冲突
        safeWriteJSON(c, msg)
    }
}

func excludeID(id string) func(string) bool { return func(x string) bool { return x == id } }
func noExclude() func(string) bool          { return func(x string) bool { return false } }

// 管理后台相关函数
func initUploadDirs() {
	os.MkdirAll(mapsDir, 0755)
	os.MkdirAll(assetsDir, 0755)
	os.MkdirAll(charactersDir, 0755)
}

// 解析地图文件中的素材依赖
func parseMapAssets(mapFilePath string) ([]string, error) {
	data, err := ioutil.ReadFile(mapFilePath)
	if err != nil {
		return nil, err
	}

	var mapData struct {
		Tilesets []struct {
			Image string `json:"image"`
		} `json:"tilesets"`
	}

	err = json.Unmarshal(data, &mapData)
	if err != nil {
		return nil, err
	}

	var assets []string
	for _, tileset := range mapData.Tilesets {
		if tileset.Image != "" {
			assets = append(assets, tileset.Image)
		}
	}

	return assets, nil
}

// 检查缺失的素材（根据文件名进行归一化匹配）
func checkMissingAssets(requiredAssets []string) []string {
	storageMutex.RLock()
	defer storageMutex.RUnlock()

	var missing []string
	for _, asset := range requiredAssets {
		// 地图里的 tileset.image 可能包含路径，统一取 basename
		requiredBase := filepath.Base(asset)
		found := false
		for _, assetInfo := range assetStorage {
			// 上传保存的文件名形如 "asset_<ts>_<original>"，与地图里的原始文件名不同
			storedBase := filepath.Base(assetInfo.FileName)
			// 使用后缀匹配来忽略前缀，或直接比较basename
			if strings.HasSuffix(storedBase, requiredBase) || strings.EqualFold(storedBase, requiredBase) {
				found = true
				break
			}
		}
		if !found {
			missing = append(missing, requiredBase)
		}
	}
	return missing
}

func handleAdminPanel(w http.ResponseWriter, r *http.Request) {
    setCORS(w, r)
    if r.Method == "OPTIONS" {
        return
    }
    
    // 提供admin.html文件
    http.ServeFile(w, r, "../admin.html")
}

func handleMapsAPI(w http.ResponseWriter, r *http.Request) {
    setCORS(w, r)
    if r.Method == "OPTIONS" {
        return
    }
    
    w.Header().Set("Content-Type", "application/json")
    
    storageMutex.RLock()
    maps := make([]*MapInfo, 0, len(mapStorage))
    for _, mapInfo := range mapStorage {
        // 创建副本并重新检查缺失的素材
        mapCopy := *mapInfo
        mapCopy.MissingAssets = checkMissingAssets(mapInfo.RequiredAssets)
        maps = append(maps, &mapCopy)
    }
    storageMutex.RUnlock()
    
    response := AdminResponse{
        Success: true,
        Data:    maps,
    }
    json.NewEncoder(w).Encode(response)
}

func handleAssetsAPI(w http.ResponseWriter, r *http.Request) {
    setCORS(w, r)
    if r.Method == "OPTIONS" {
        return
    }
    
    w.Header().Set("Content-Type", "application/json")
    
    storageMutex.RLock()
    assets := make([]*AssetInfo, 0, len(assetStorage))
    for _, assetInfo := range assetStorage {
        assets = append(assets, assetInfo)
    }
    storageMutex.RUnlock()
    
    response := AdminResponse{
        Success: true,
        Data:    assets,
    }
    json.NewEncoder(w).Encode(response)
}

func handleMapUpload(w http.ResponseWriter, r *http.Request) {
    setCORS(w, r)
    if r.Method == "OPTIONS" {
        return
    }
    
    w.Header().Set("Content-Type", "application/json")
    
    if r.Method != "POST" {
        response := AdminResponse{
            Success: false,
            Message: "Method not allowed",
        }
        w.WriteHeader(http.StatusMethodNotAllowed)
        json.NewEncoder(w).Encode(response)
        return
    }
    
    // 解析multipart form
    err := r.ParseMultipartForm(10 << 20) // 10MB max
    if err != nil {
        response := AdminResponse{
            Success: false,
            Message: "Failed to parse form: " + err.Error(),
        }
        w.WriteHeader(http.StatusBadRequest)
        json.NewEncoder(w).Encode(response)
        return
    }
    
    file, header, err := r.FormFile("file")
    if err != nil {
        response := AdminResponse{
            Success: false,
            Message: "Failed to get file: " + err.Error(),
        }
        w.WriteHeader(http.StatusBadRequest)
        json.NewEncoder(w).Encode(response)
        return
    }
    defer file.Close()
    
    // 验证文件类型
    if !strings.HasSuffix(strings.ToLower(header.Filename), ".tmj") && 
       !strings.HasSuffix(strings.ToLower(header.Filename), ".json") {
        response := AdminResponse{
            Success: false,
            Message: "Invalid file type. Only .tmj and .json files are allowed",
        }
        w.WriteHeader(http.StatusBadRequest)
        json.NewEncoder(w).Encode(response)
        return
    }
    
    // 读取并解析地图数据
    fileBytes, err := io.ReadAll(file)
    if err != nil {
        response := AdminResponse{
            Success: false,
            Message: "Failed to read file: " + err.Error(),
        }
        w.WriteHeader(http.StatusInternalServerError)
        json.NewEncoder(w).Encode(response)
        return
    }
    
    var tiledMap TiledMap
    err = json.Unmarshal(fileBytes, &tiledMap)
    if err != nil {
        response := AdminResponse{
            Success: false,
            Message: "Invalid map file format: " + err.Error(),
        }
        w.WriteHeader(http.StatusBadRequest)
        json.NewEncoder(w).Encode(response)
        return
    }
    
    // 生成唯一ID和文件名
    id := fmt.Sprintf("map_%d", time.Now().Unix())
    fileName := fmt.Sprintf("%s_%s", id, header.Filename)
    filePath := filepath.Join(mapsDir, fileName)
    
    // 保存文件
    err = os.WriteFile(filePath, fileBytes, 0644)
    if err != nil {
        response := AdminResponse{
            Success: false,
            Message: "Failed to save file: " + err.Error(),
        }
        w.WriteHeader(http.StatusInternalServerError)
        json.NewEncoder(w).Encode(response)
        return
    }
    
    // 解析地图中的素材依赖
    requiredAssets, err := parseMapAssets(filePath)
    if err != nil {
        log.Printf("解析地图素材依赖失败: %v", err)
        requiredAssets = []string{} // 如果解析失败，设为空数组
    }

    // 检查缺失的素材
    missingAssets := checkMissingAssets(requiredAssets)

    // 创建地图信息
    mapInfo := &MapInfo{
        ID:             id,
        Name:           strings.TrimSuffix(header.Filename, filepath.Ext(header.Filename)),
        FileName:       fileName,
        Width:          tiledMap.Width,
        Height:         tiledMap.Height,
        TileWidth:      tiledMap.TileWidth,
        TileHeight:     tiledMap.TileHeight,
        CreatedAt:      time.Now(),
        IsActive:       false,
        RequiredAssets: requiredAssets,
        MissingAssets:  missingAssets,
    }
    
    // 存储到内存
    storageMutex.Lock()
    mapStorage[id] = mapInfo
    storageMutex.Unlock()
    
    response := AdminResponse{
        Success: true,
        Message: "Map uploaded successfully",
        Data:    mapInfo,
    }
    json.NewEncoder(w).Encode(response)
}

func handleAssetUpload(w http.ResponseWriter, r *http.Request) {
    setCORS(w, r)
    if r.Method == "OPTIONS" {
        return
    }
    
    w.Header().Set("Content-Type", "application/json")
    
    if r.Method != "POST" {
        response := AdminResponse{
            Success: false,
            Message: "Method not allowed",
        }
        w.WriteHeader(http.StatusMethodNotAllowed)
        json.NewEncoder(w).Encode(response)
        return
    }
    
    // 解析multipart form
    err := r.ParseMultipartForm(10 << 20) // 10MB max
    if err != nil {
        response := AdminResponse{
            Success: false,
            Message: "Failed to parse form: " + err.Error(),
        }
        w.WriteHeader(http.StatusBadRequest)
        json.NewEncoder(w).Encode(response)
        return
    }
    
    file, header, err := r.FormFile("file")
    if err != nil {
        response := AdminResponse{
            Success: false,
            Message: "Failed to get file: " + err.Error(),
        }
        w.WriteHeader(http.StatusBadRequest)
        json.NewEncoder(w).Encode(response)
        return
    }
    defer file.Close()
    
    // 验证文件类型
    ext := strings.ToLower(filepath.Ext(header.Filename))
    if ext != ".png" && ext != ".jpg" && ext != ".jpeg" {
        response := AdminResponse{
            Success: false,
            Message: "Invalid file type. Only .png, .jpg, .jpeg files are allowed",
        }
        w.WriteHeader(http.StatusBadRequest)
        json.NewEncoder(w).Encode(response)
        return
    }
    
    // 生成唯一ID和文件名
    id := fmt.Sprintf("asset_%d", time.Now().Unix())
    fileName := fmt.Sprintf("%s_%s", id, header.Filename)
    filePath := filepath.Join(assetsDir, fileName)
    
    // 保存文件
    outFile, err := os.Create(filePath)
    if err != nil {
        response := AdminResponse{
            Success: false,
            Message: "Failed to create file: " + err.Error(),
        }
        w.WriteHeader(http.StatusInternalServerError)
        json.NewEncoder(w).Encode(response)
        return
    }
    defer outFile.Close()
    
    _, err = io.Copy(outFile, file)
    if err != nil {
        response := AdminResponse{
            Success: false,
            Message: "Failed to save file: " + err.Error(),
        }
        w.WriteHeader(http.StatusInternalServerError)
        json.NewEncoder(w).Encode(response)
        return
    }
    
    // 创建资源信息（这里简化处理，实际应该读取图片尺寸）
    assetInfo := &AssetInfo{
        ID:        id,
        Name:      strings.TrimSuffix(header.Filename, filepath.Ext(header.Filename)),
        FileName:  fileName,
        Type:      "image",
        Width:     0, // 实际应用中应该读取图片尺寸
        Height:    0,
        CreatedAt: time.Now(),
    }
    
    // 存储到内存
    storageMutex.Lock()
    assetStorage[id] = assetInfo
    storageMutex.Unlock()
    
    response := AdminResponse{
        Success: true,
        Message: "Asset uploaded successfully",
        Data:    assetInfo,
    }
    json.NewEncoder(w).Encode(response)
}

func handleMapDetail(w http.ResponseWriter, r *http.Request) {
    setCORS(w, r)
    if r.Method == "OPTIONS" {
        return
    }
    
    w.Header().Set("Content-Type", "application/json")
    
    // 从URL路径中提取ID
    path := strings.TrimPrefix(r.URL.Path, "/api/admin/maps/")
    id := strings.Split(path, "/")[0]
    
    if id == "" {
        response := AdminResponse{
            Success: false,
            Message: "Map ID is required",
        }
        w.WriteHeader(http.StatusBadRequest)
        json.NewEncoder(w).Encode(response)
        return
    }
    
    switch r.Method {
    case "DELETE":
        storageMutex.Lock()
        mapInfo, exists := mapStorage[id]
        if !exists {
            storageMutex.Unlock()
            response := AdminResponse{
                Success: false,
                Message: "Map not found",
            }
            w.WriteHeader(http.StatusNotFound)
            json.NewEncoder(w).Encode(response)
            return
        }
        
        // 删除文件
        filePath := filepath.Join(mapsDir, mapInfo.FileName)
        os.Remove(filePath)
        
        // 从内存中删除
        delete(mapStorage, id)
        storageMutex.Unlock()
        
        response := AdminResponse{
            Success: true,
            Message: "Map deleted successfully",
        }
        json.NewEncoder(w).Encode(response)
        
    case "PUT":
        // 更新地图状态（如设为活动地图）
        var updateData map[string]interface{}
        err := json.NewDecoder(r.Body).Decode(&updateData)
        if err != nil {
            response := AdminResponse{
                Success: false,
                Message: "Invalid request body",
            }
            w.WriteHeader(http.StatusBadRequest)
            json.NewEncoder(w).Encode(response)
            return
        }
        
        storageMutex.Lock()
        mapInfo, exists := mapStorage[id]
        if !exists {
            storageMutex.Unlock()
            response := AdminResponse{
                Success: false,
                Message: "Map not found",
            }
            w.WriteHeader(http.StatusNotFound)
            json.NewEncoder(w).Encode(response)
            return
        }
        
        if active, ok := updateData["active"].(bool); ok && active {
            // 将所有其他地图设为非活动
            for _, m := range mapStorage {
                m.IsActive = false
            }
            // 设置当前地图为活动
            mapInfo.IsActive = true
        }
        storageMutex.Unlock()
        
        response := AdminResponse{
            Success: true,
            Message: "Map updated successfully",
            Data:    mapInfo,
        }
        json.NewEncoder(w).Encode(response)
        
    default:
        response := AdminResponse{
            Success: false,
            Message: "Method not allowed",
        }
        w.WriteHeader(http.StatusMethodNotAllowed)
        json.NewEncoder(w).Encode(response)
    }
}

func handleAssetDetail(w http.ResponseWriter, r *http.Request) {
    setCORS(w, r)
    if r.Method == "OPTIONS" {
        return
    }
    
    w.Header().Set("Content-Type", "application/json")
    
    // 从URL路径中提取ID
    path := strings.TrimPrefix(r.URL.Path, "/api/admin/assets/")
    id := strings.Split(path, "/")[0]
    
    if id == "" {
        response := AdminResponse{
            Success: false,
            Message: "Asset ID is required",
        }
        w.WriteHeader(http.StatusBadRequest)
        json.NewEncoder(w).Encode(response)
        return
    }
    
    switch r.Method {
    case "DELETE":
        storageMutex.Lock()
        assetInfo, exists := assetStorage[id]
        if !exists {
            storageMutex.Unlock()
            response := AdminResponse{
                Success: false,
                Message: "Asset not found",
            }
            w.WriteHeader(http.StatusNotFound)
            json.NewEncoder(w).Encode(response)
            return
        }
        
        // 删除文件
        filePath := filepath.Join(assetsDir, assetInfo.FileName)
        os.Remove(filePath)
        
        // 从内存中删除
        delete(assetStorage, id)
        storageMutex.Unlock()
        
        response := AdminResponse{
            Success: true,
            Message: "Asset deleted successfully",
        }
        json.NewEncoder(w).Encode(response)
        
    default:
        response := AdminResponse{
            Success: false,
            Message: "Method not allowed",
        }
        w.WriteHeader(http.StatusMethodNotAllowed)
        json.NewEncoder(w).Encode(response)
    }
}

func handleCharactersAPI(w http.ResponseWriter, r *http.Request) {
    setCORS(w, r)
    if r.Method == "OPTIONS" {
        return
    }
    
    w.Header().Set("Content-Type", "application/json")
    
    storageMutex.RLock()
    characters := make([]*CharacterInfo, 0, len(characterStorage))
    for _, characterInfo := range characterStorage {
        characters = append(characters, characterInfo)
    }
    storageMutex.RUnlock()
    
    response := AdminResponse{
        Success: true,
        Data:    characters,
    }
    json.NewEncoder(w).Encode(response)
}

// 处理人物精灵图上传
func handleCharacterUpload(w http.ResponseWriter, r *http.Request) {
	setCORS(w, r)
	if r.Method == "OPTIONS" {
		w.WriteHeader(http.StatusOK)
		return
	}

	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	// 解析multipart form
	err := r.ParseMultipartForm(10 << 20) // 10MB
	if err != nil {
		http.Error(w, "无法解析表单数据", http.StatusBadRequest)
		return
	}

	// 获取文件
	file, header, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "无法获取上传文件", http.StatusBadRequest)
		return
	}
	defer file.Close()

	// 获取表单参数
	name := r.FormValue("name")
	if name == "" {
		name = strings.TrimSuffix(header.Filename, filepath.Ext(header.Filename))
	}

	// 验证文件类型
	if !strings.HasSuffix(strings.ToLower(header.Filename), ".png") {
		http.Error(w, "只支持PNG格式的精灵图", http.StatusBadRequest)
		return
	}

	// 生成唯一ID和文件名
	characterID := fmt.Sprintf("char_%d", time.Now().UnixNano())
	fileName := fmt.Sprintf("%s_%s", characterID, header.Filename)
	filePath := filepath.Join(charactersDir, fileName)

	// 首先读取图片以获取尺寸信息
    imgConfig, _, err := image.DecodeConfig(file)
    if err != nil {
        log.Printf("解码图片失败: %v", err)
        http.Error(w, "无法读取图片信息", http.StatusBadRequest)
        return
    }

    // 重置文件指针到开始位置
    file.Seek(0, 0)

    // 保存文件
    dst, err := os.Create(filePath)
    if err != nil {
        log.Printf("创建文件失败: %v", err)
        http.Error(w, "保存文件失败", http.StatusInternalServerError)
        return
    }
    defer dst.Close()

    _, err = io.Copy(dst, file)
    if err != nil {
        log.Printf("复制文件失败: %v", err)
        http.Error(w, "保存文件失败", http.StatusInternalServerError)
        return
    }

    // 根据3x4网格计算每帧尺寸
    frameWidth := imgConfig.Width / 3   // 3列
    frameHeight := imgConfig.Height / 4 // 4行

    log.Printf("图片尺寸: %dx%d, 每帧尺寸: %dx%d", imgConfig.Width, imgConfig.Height, frameWidth, frameHeight)

	// 根据用户描述生成默认动画配置（3x4网格，4个动作，每个动作3帧）
    animations := []AnimationConfig{
        // 向上动作（第0行，帧0-2）
        {Name: "up", StartFrame: 0, EndFrame: 2, FrameRate: 8, Loop: true},
        // 向下动作（第1行，帧3-5）
        {Name: "down", StartFrame: 3, EndFrame: 5, FrameRate: 8, Loop: true},
        // 向左动作（第2行，帧6-8）
        {Name: "left", StartFrame: 6, EndFrame: 8, FrameRate: 8, Loop: true},
        // 向右动作（第3行，帧9-11）
        {Name: "right", StartFrame: 9, EndFrame: 11, FrameRate: 8, Loop: true},
    }

	// 创建人物信息（使用动态获取的图片尺寸）
    characterInfo := &CharacterInfo{
        ID:          characterID,
        Name:        name,
        FileName:    fileName,
        Width:       imgConfig.Width,  // 使用实际图片宽度
        Height:      imgConfig.Height, // 使用实际图片高度
        FrameWidth:  frameWidth,       // 计算得出的每帧宽度
        FrameHeight: frameHeight,      // 计算得出的每帧高度
        Rows:        4,                // 4个方向
        Cols:        3,                // 每个方向3帧
        Animations:  animations,
        CreatedAt:   time.Now(),
    }

	// 保存到内存存储
	storageMutex.Lock()
	characterStorage[characterID] = characterInfo
	storageMutex.Unlock()

	log.Printf("人物精灵图上传成功: %s (ID: %s)", name, characterID)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(AdminResponse{
		Success: true,
		Message: "人物精灵图上传成功",
		Data:    characterInfo,
	})
}

// 处理人物精灵图详情API
func handleCharacterDetail(w http.ResponseWriter, r *http.Request) {
	setCORS(w, r)
	if r.Method == "OPTIONS" {
		w.WriteHeader(http.StatusOK)
		return
	}

	// 从URL路径中提取人物ID
	path := r.URL.Path
	characterID := strings.TrimPrefix(path, "/api/admin/characters/")
	if characterID == "" {
		http.Error(w, "缺少人物ID", http.StatusBadRequest)
		return
	}

	storageMutex.RLock()
	characterInfo, exists := characterStorage[characterID]
	storageMutex.RUnlock()

	if !exists {
		http.Error(w, "人物精灵图不存在", http.StatusNotFound)
		return
	}

	switch r.Method {
	case "GET":
		// 返回人物详细信息
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(AdminResponse{
			Success: true,
			Message: "获取人物详情成功",
			Data:    characterInfo,
		})

	case "DELETE":
		// 删除人物精灵图
		filePath := filepath.Join(charactersDir, characterInfo.FileName)
		err := os.Remove(filePath)
		if err != nil {
			log.Printf("删除文件失败: %v", err)
		}

		storageMutex.Lock()
		delete(characterStorage, characterID)
		storageMutex.Unlock()

		log.Printf("人物精灵图删除成功: %s (ID: %s)", characterInfo.Name, characterID)

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(AdminResponse{
			Success: true,
			Message: "人物精灵图删除成功",
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func handleUploads(w http.ResponseWriter, r *http.Request) {
    setCORS(w, r)
    if r.Method == "OPTIONS" {
        return
    }
    
    // 提供上传文件的静态访问
    path := strings.TrimPrefix(r.URL.Path, "/uploads/")
    filePath := filepath.Join(uploadDir, path)
    
    // 安全检查，防止路径遍历攻击
    if strings.Contains(path, "..") {
        http.Error(w, "Invalid path", http.StatusBadRequest)
        return
    }
    
    http.ServeFile(w, r, filePath)
}

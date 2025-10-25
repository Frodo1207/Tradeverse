<template>
  <div class="admin-container">
    <div class="admin-header">
      <h1>🎮 游戏管理后台</h1>
      <button @click="$emit('back-to-game')" class="back-btn">返回游戏</button>
    </div>

    <!-- 标签页导航 -->
    <div class="tabs">
      <button 
        v-for="tab in tabs" 
        :key="tab.key"
        :class="['tab', { active: currentTab === tab.key }]"
        @click="switchTab(tab.key)"
      >
        {{ tab.label }}
      </button>
    </div>

    <!-- 地图管理 -->
    <div v-show="currentTab === 'maps'" class="tab-content">
      <div class="admin-section">
        <h3>📁 上传地图文件</h3>
        <div class="upload-group">
          <input ref="mapFileInput" type="file" accept=".json,.tmj" @change="handleMapFileSelect">
          <button @click="uploadMap" :disabled="!selectedMapFile || uploading" class="btn-primary">
            {{ uploading ? '上传中...' : '上传地图' }}
          </button>
        </div>
      </div>

      <div class="admin-section">
        <h3>🗺️ 地图列表</h3>
        <div class="file-list">
          <div v-if="maps.length === 0" class="loading">暂无地图文件</div>
          <div v-for="map in maps" :key="map.id" :class="['file-item', { active: map.isActive }]">
            <h4>🗺️ {{ map.name }}</h4>
            <div class="file-info">尺寸: {{ map.width }} × {{ map.height }}</div>
            <div class="file-info">瓦片: {{ map.tileWidth }} × {{ map.tileHeight }}px</div>
            <div class="file-info">文件: {{ map.fileName }}</div>
            <div class="file-info">上传: {{ formatDate(map.createdAt) }}</div>
            <div v-if="map.requiredAssets && map.requiredAssets.length > 0" class="file-info">
              📦 需要素材: {{ map.requiredAssets.join(', ') }}
            </div>
            <div v-if="map.missingAssets && map.missingAssets.length > 0" class="file-info error">
              ⚠️ 缺失素材: {{ map.missingAssets.join(', ') }}
            </div>
            <div v-else class="file-info success">✅ 素材完整</div>
            <div v-if="map.isActive" class="file-info success">✅ 当前活动地图</div>
            <div class="file-actions">
              <button @click="setActiveMap(map.id)" class="btn-success">设为活动</button>
              <button @click="deleteMap(map.id)" class="btn-danger">删除</button>
              <button v-if="map.missingAssets && map.missingAssets.length > 0" 
                      @click="showMissingAssets(map)" class="btn-warning">
                上传缺失素材
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 资源管理 -->
    <div v-show="currentTab === 'assets'" class="tab-content">
      <div class="admin-section">
        <h3>🎨 上传资源文件</h3>
        <div class="upload-group">
          <input ref="assetFileInput" type="file" accept=".png,.jpg,.jpeg" @change="handleAssetFileSelect">
          <button @click="uploadAsset" :disabled="!selectedAssetFile || uploading" class="btn-primary">
            {{ uploading ? '上传中...' : '上传资源' }}
          </button>
        </div>
      </div>

      <div class="admin-section">
        <h3>🎨 资源列表</h3>
        <div class="file-list">
          <div v-if="assets.length === 0" class="loading">暂无资源文件</div>
          <div v-for="asset in assets" :key="asset.id" class="file-item">
            <h4>🎨 {{ asset.name }}</h4>
            <img :src="`/uploads/assets/${asset.fileName}`" class="asset-preview" :alt="asset.name" @error="handleImageError">
            <div class="file-info">类型: {{ asset.type }}</div>
            <div class="file-info">文件: {{ asset.fileName }}</div>
            <div class="file-info">上传: {{ formatDate(asset.createdAt) }}</div>
            <div class="file-actions">
              <button @click="deleteAsset(asset.id)" class="btn-danger">删除</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 角色管理 -->
    <div v-show="currentTab === 'characters'" class="tab-content">
      <div class="admin-section">
        <h3>👤 上传角色精灵图</h3>
        <div class="upload-group">
          <input ref="characterFileInput" type="file" accept=".png" @change="handleCharacterFileSelect">
          <input 
            v-model="characterName" 
            type="text" 
            placeholder="角色名称（可选）" 
            class="character-name-input"
          >
          <button @click="uploadCharacter" :disabled="!selectedCharacterFile || uploading" class="btn-primary">
            {{ uploading ? '上传中...' : '上传角色' }}
          </button>
        </div>
        <div class="file-info">
          <p>📋 要求：PNG格式，3x4网格布局（3列4行）</p>
          <p>🎯 动画顺序：上、下、左、右（每个方向3帧）</p>
        </div>
      </div>

      <div class="admin-section">
        <h3>👥 角色列表</h3>
        <div class="file-list">
          <div v-if="characters.length === 0" class="loading">暂无角色精灵图</div>
          <div v-for="character in characters" :key="character.id" class="file-item">
            <h4>👤 {{ character.name }}</h4>
            
            <!-- 静态预览 -->
            <div class="preview-section">
              <h5>静态预览</h5>
              <img :src="`/uploads/characters/${character.fileName}`" class="character-preview" :alt="character.name" @error="handleImageError">
            </div>
            
            <!-- 动画预览 -->
            <div class="preview-section">
              <h5>动画预览</h5>
              <div class="animation-preview">
                <canvas 
                  :data-character-id="character.id"
                  :width="character.frameWidth * 2" 
                  :height="character.frameHeight * 2"
                  class="animation-canvas"
                ></canvas>
                <div class="animation-controls">
                  <select v-model="character.selectedDirection" @change="playCharacterAnimation(character)">
                    <option value="down">⬇️ 向下</option>
                    <option value="up">⬆️ 向上</option>
                    <option value="left">⬅️ 向左</option>
                    <option value="right">➡️ 向右</option>
                  </select>
                  <button @click="toggleCharacterAnimation(character)" class="btn-primary btn-sm">
                    {{ character.isPlaying ? '⏸️ 暂停' : '▶️ 播放' }}
                  </button>
                </div>
              </div>
            </div>
            
            <div class="file-info">文件: {{ character.fileName }}</div>
            <div class="file-info">尺寸: {{ character.width }} × {{ character.height }}px</div>
            <div class="file-info">帧大小: {{ character.frameWidth }} × {{ character.frameHeight }}px</div>
            <div class="file-info">网格: {{ character.cols }}列 × {{ character.rows }}行</div>
            <div class="file-info">上传: {{ formatDate(character.createdAt) }}</div>
            <div class="file-actions">
              <button @click="deleteCharacter(character.id)" class="btn-danger">删除</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 地图预览 -->
    <div v-show="currentTab === 'preview'" class="tab-content">
      <div class="admin-section">
        <h3>🔍 地图预览</h3>
        <div class="upload-group">
          <select v-model="selectedPreviewMap" @change="loadMapPreview">
            <option value="">请选择地图...</option>
            <option v-for="map in maps" :key="map.id" :value="map.id">
              {{ map.name }} ({{ map.width }}×{{ map.height }})
            </option>
          </select>
          <button @click="loadMapPreview" :disabled="!selectedPreviewMap || previewLoading" class="btn-warning">
            {{ previewLoading ? '加载中...' : '加载预览' }}
          </button>
        </div>
        
        <div class="preview-container" ref="previewContainer">
          <div v-if="!selectedPreviewMap" class="loading">请选择地图进行预览</div>
        </div>

        <div v-if="layerControls.length > 0" class="upload-group" style="margin-top: 10px;">
          <h4>图层显示控制</h4>
          <div class="layer-controls">
            <div v-for="(layer, index) in layerControls" :key="index" class="file-info">
              <input 
                :id="`layer-toggle-${layer.name}-${index}`"
                type="checkbox" 
                v-model="layer.visible"
                @change="toggleLayer(layer)"
              >
              <label :for="`layer-toggle-${layer.name}-${index}`">
                显示图层: {{ layer.name }}
              </label>
            </div>
          </div>
        </div>

        <div class="file-info">
          <p>使用鼠标拖拽移动视角</p>
          <p>使用鼠标滚轮缩放</p>
        </div>
      </div>
    </div>

    <!-- 状态信息 -->
    <div class="status-info">
      <div v-for="(status, index) in statusMessages" :key="index" :class="['status-message', status.type]">
        [{{ status.time }}] {{ status.message }}
      </div>
    </div>
  </div>
</template>

<script>
import { ref, reactive, onMounted, nextTick } from 'vue'
import NetworkManager from '../core/NetworkManager.js'

export default {
  name: 'AdminPanel',
  emits: ['back-to-game'],
  setup() {
    const networkManager = new NetworkManager()
    const currentTab = ref('maps')
    const maps = ref([])
    const assets = ref([])
    const characters = ref([])
    const selectedMapFile = ref(null)
    const selectedAssetFile = ref(null)
    const selectedCharacterFile = ref(null)
    const characterName = ref('')
    const uploading = ref(false)
    const selectedPreviewMap = ref('')
    const previewLoading = ref(false)
    const layerControls = ref([])
    const statusMessages = ref([])
    const previewContainer = ref(null)
    const mapFileInput = ref(null)
    const assetFileInput = ref(null)
    const characterFileInput = ref(null)
    
    let previewGame = null
    let mapLoader = null

    const tabs = [
      { key: 'maps', label: '地图管理' },
      { key: 'assets', label: '资源管理' },
      { key: 'characters', label: '角色管理' },
      { key: 'preview', label: '地图预览' }
    ]

    const switchTab = (tabName) => {
      currentTab.value = tabName
      if (tabName === 'preview') {
        updatePreviewMapSelect()
      } else if (tabName === 'characters') {
        loadCharacters()
      }
    }

    const showStatus = (message, type = '') => {
      const timestamp = new Date().toLocaleTimeString()
      statusMessages.value.push({ message, type, time: timestamp })
      // 保持最新的10条消息
      if (statusMessages.value.length > 10) {
        statusMessages.value.shift()
      }
    }

    const formatDate = (dateString) => {
      return new Date(dateString).toLocaleString()
    }

    const handleImageError = (event) => {
      event.target.style.display = 'none'
    }

    const handleMapFileSelect = (event) => {
      selectedMapFile.value = event.target.files[0]
    }

    const handleAssetFileSelect = (event) => {
      selectedAssetFile.value = event.target.files[0]
    }

    const handleCharacterFileSelect = (event) => {
      selectedCharacterFile.value = event.target.files[0]
    }

    const uploadMap = async () => {
      if (!selectedMapFile.value) {
        showStatus('请选择地图文件', 'error')
        return
      }

      uploading.value = true
      try {
        showStatus('正在上传地图文件...', 'info')
        const data = await networkManager.uploadMap(selectedMapFile.value)

        if (data.success) {
          showStatus('地图上传成功！', 'success')
          loadMaps()
          selectedMapFile.value = null
          mapFileInput.value.value = ''
        } else {
          showStatus('上传失败: ' + data.message, 'error')
        }
      } catch (error) {
        showStatus('上传出错: ' + error.message, 'error')
      } finally {
        uploading.value = false
      }
    }

    const uploadAsset = async () => {
      if (!selectedAssetFile.value) {
        showStatus('请选择资源文件', 'error')
        return
      }

      uploading.value = true
      try {
        showStatus('正在上传资源文件...', 'info')
        const data = await networkManager.uploadAsset(selectedAssetFile.value)

        if (data.success) {
          showStatus('资源上传成功！', 'success')
          loadAssets()
          selectedAssetFile.value = null
          assetFileInput.value.value = ''
        } else {
          showStatus('上传失败: ' + data.message, 'error')
        }
      } catch (error) {
        showStatus('上传出错: ' + error.message, 'error')
      } finally {
        uploading.value = false
      }
    }

    const loadMaps = async () => {
      try {
        const data = await networkManager.getMaps()
        if (data.success && data.data) {
          maps.value = data.data
        }
      } catch (error) {
        showStatus('加载地图列表失败: ' + error.message, 'error')
      }
    }

    const loadAssets = async () => {
      try {
        const data = await networkManager.getAssets()
        if (data.success && data.data) {
          assets.value = data.data
        }
      } catch (error) {
        showStatus('加载资源列表失败: ' + error.message, 'error')
      }
    }

    const deleteMap = async (id) => {
      if (!confirm('确定要删除这个地图吗？')) return

      try {
        const data = await networkManager.deleteMap(id)

        if (data.success) {
          showStatus('地图删除成功', 'success')
          loadMaps()
        } else {
          showStatus('删除失败: ' + data.message, 'error')
        }
      } catch (error) {
        showStatus('删除出错: ' + error.message, 'error')
      }
    }

    const deleteAsset = async (id) => {
      if (!confirm('确定要删除这个资源吗？')) return

      try {
        const data = await networkManager.deleteAsset(id)

        if (data.success) {
          showStatus('资源删除成功', 'success')
          loadAssets()
        } else {
          showStatus('删除失败: ' + data.message, 'error')
        }
      } catch (error) {
        showStatus('删除出错: ' + error.message, 'error')
      }
    }

    const uploadCharacter = async () => {
      if (!selectedCharacterFile.value) {
        showStatus('请选择角色精灵图文件', 'error')
        return
      }

      uploading.value = true
      try {
        showStatus('正在上传角色精灵图...', 'info')
        const data = await networkManager.uploadCharacter(selectedCharacterFile.value, characterName.value.trim())

        if (data.success) {
          showStatus('角色上传成功！', 'success')
          loadCharacters()
          selectedCharacterFile.value = null
          characterName.value = ''
          characterFileInput.value.value = ''
        } else {
          showStatus('上传失败: ' + data.message, 'error')
        }
      } catch (error) {
        showStatus('上传出错: ' + error.message, 'error')
      } finally {
        uploading.value = false
      }
    }

    const loadCharacters = async () => {
      try {
        const data = await networkManager.getCharacters()
        if (data.success && data.data) {
          characters.value = data.data.map(character => ({
            ...character,
            selectedDirection: 'down',
            isPlaying: false,
            animationFrame: 0,
            animationTimer: null,
            spriteImage: null
          }))
          // 预加载精灵图
          characters.value.forEach(loadCharacterSprite)
        }
      } catch (error) {
        showStatus('加载角色列表失败: ' + error.message, 'error')
      }
    }

    const deleteCharacter = async (id) => {
      if (!confirm('确定要删除这个角色吗？')) return

      try {
        const data = await networkManager.deleteCharacter(id)

        if (data.success) {
          showStatus('角色删除成功', 'success')
          loadCharacters()
        } else {
          showStatus('删除失败: ' + data.message, 'error')
        }
      } catch (error) {
        showStatus('删除出错: ' + error.message, 'error')
      }
    }

    // 动画相关函数
    const loadCharacterSprite = (character) => {
      const img = new Image()
      img.onload = () => {
        character.spriteImage = img
        // 初始化动画预览
        nextTick(() => {
          playCharacterAnimation(character)
        })
      }
      img.src = `/uploads/characters/${character.fileName}`
    }

    const getDirectionRow = (direction) => {
      const directionMap = {
        'up': 0,
        'down': 1,
        'left': 2,
        'right': 3
      }
      return directionMap[direction] || 1
    }

    const playCharacterAnimation = (character) => {
      if (!character.spriteImage) return
      
      // 使用更可靠的方式获取canvas元素
      const canvas = document.querySelector(`canvas[data-character-id="${character.id}"]`)
      if (!canvas) return
      
      const ctx = canvas.getContext('2d')
      const row = getDirectionRow(character.selectedDirection)
      
      const drawFrame = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        
        const sourceX = character.animationFrame * character.frameWidth
        const sourceY = row * character.frameHeight
        
        ctx.drawImage(
          character.spriteImage,
          sourceX, sourceY,
          character.frameWidth, character.frameHeight,
          0, 0,
          canvas.width, canvas.height
        )
        
        if (character.isPlaying) {
          character.animationFrame = (character.animationFrame + 1) % 3
        }
      }
      
      drawFrame()
      
      if (character.animationTimer) {
        clearInterval(character.animationTimer)
      }
      
      if (character.isPlaying) {
        character.animationTimer = setInterval(drawFrame, 200)
      }
    }

    const toggleCharacterAnimation = (character) => {
      character.isPlaying = !character.isPlaying
      playCharacterAnimation(character)
    }

    const setActiveMap = async (id) => {
      try {
        const data = await networkManager.setActiveMap(id)

        if (data.success) {
          showStatus('活动地图设置成功', 'success')
          loadMaps()
        } else {
          showStatus('设置失败: ' + data.message, 'error')
        }
      } catch (error) {
        showStatus('设置出错: ' + error.message, 'error')
      }
    }

    const showMissingAssets = (map) => {
      if (map.missingAssets && map.missingAssets.length > 0) {
        const missingList = map.missingAssets.join('\n')
        alert(`地图 "${map.name}" 缺失以下素材文件：\n\n${missingList}\n\n请在资源管理标签页中上传这些文件。`)
        switchTab('assets')
      }
    }

    const updatePreviewMapSelect = () => {
      // 当切换到预览标签时更新地图列表
      loadMaps()
    }

    // 这里需要引入Phaser和地图加载逻辑
    const loadMapPreview = async () => {
      if (!selectedPreviewMap.value) {
        showStatus('请选择要预览的地图', 'warning')
        return
      }

      if (previewLoading.value) {
        showStatus('正在加载预览，请稍候...', 'info')
        return
      }

      previewLoading.value = true
      layerControls.value = []

      if (previewGame) {
        previewGame.destroy(true)
        previewGame = null
      }

      previewContainer.value.innerHTML = '<div id="preview-canvas"></div>'

      try {
        // 获取地图和素材信息
        const [mapsData, assetsData] = await Promise.all([
          networkManager.getMaps(),
          networkManager.getAssets()
        ])

        const mapInfo = mapsData.data.find(m => m.id === selectedPreviewMap.value)
        if (!mapInfo) throw new Error('未找到所选地图')

        if (mapInfo.missingAssets && mapInfo.missingAssets.length > 0) {
          throw new Error('该地图存在缺失素材，无法预览：' + mapInfo.missingAssets.join(', '))
        }

        const mapData = await networkManager.getMapData(mapInfo.fileName)
        const assetsList = assetsData.data || []

        // 生成渲染配置
        const mapConfig = generateMapConfig(mapData, assetsList)

        // 创建Phaser游戏
        const phaserConfig = {
          type: window.Phaser.AUTO,
          width: 960,
          height: 600,
          parent: 'preview-canvas',
          backgroundColor: '#1e1e1e',
          scene: {
            preload: function() {
              mapConfig.tilesetImageMap.forEach((url, key) => {
                this.load.image(key, url)
              })
              this.cache.tilemap.add(mapConfig.mapKey, { format: 1, data: mapData })
            },
            create: function() {
              mapLoader = new UniversalMapLoader(this, mapConfig)
              mapLoader.loadMap().setupCamera().logMapInfo()
              setupLayerControls()
              showStatus(`地图预览加载完成：${mapInfo.name}`, 'success')
            }
          }
        }

        previewGame = new window.Phaser.Game(phaserConfig)

      } catch (error) {
        console.error(error)
        showStatus('地图预览加载失败: ' + error.message, 'error')
      } finally {
        previewLoading.value = false
      }
    }

    const generateMapConfig = (mapData, assetsList) => {
      const tilesetConfigs = []
      const tilesetImageMap = new Map()

      if (mapData.tilesets) {
        mapData.tilesets.forEach(ts => {
          const imageName = ts.image ? ts.image.split('/').pop().toLowerCase() : null
          if (!imageName) return

          const asset = assetsList.find(a => a.fileName.toLowerCase().endsWith(imageName))
          if (asset) {
            const imageKey = `tileset-${ts.name}`
            tilesetConfigs.push({ name: ts.name, imageKey: imageKey })
            tilesetImageMap.set(imageKey, `/uploads/assets/${asset.fileName}`)
          } else {
            showStatus(`预览缺少素材: ${imageName}`, 'error')
          }
        })
      }

      const layerConfigs = mapData.layers
        .filter(layer => layer.type === 'tilelayer')
        .map(layer => ({
          name: layer.name,
          tilesetName: layer.tileset ? layer.tileset : tilesetConfigs.map(t => t.name),
          visible: layer.visible !== false,
          alpha: layer.opacity !== undefined ? layer.opacity : 1,
        }))

      return {
        mapKey: 'preview-map',
        tilesetConfigs,
        layerConfigs,
        tilesetImageMap,
        cameraConfig: {
          zoom: 1,
          minZoom: 0.2,
          maxZoom: 4
        }
      }
    }

    const setupLayerControls = () => {
      if (!mapLoader) return
      const layers = Array.from(mapLoader.layers.values())
      layerControls.value = layers.map(({ layer, config }) => ({
        name: config.name,
        visible: layer.visible,
        layer: layer
      }))
    }

    const toggleLayer = (layerControl) => {
      if (layerControl.layer) {
        layerControl.layer.visible = layerControl.visible
      }
    }

    // UniversalMapLoader类定义
    class UniversalMapLoader {
      constructor(scene, config) {
        this.scene = scene
        this.config = {
          mapKey: 'map',
          tilesetConfigs: [],
          layerConfigs: [],
          cameraConfig: {
            zoom: 1.5,
            minZoom: 0.5,
            maxZoom: 3
          },
          ...config
        }
        
        this.map = null
        this.layers = new Map()
        this.tilesets = new Map()
      }
      
      loadMap() {
        this.map = this.scene.make.tilemap({ key: this.config.mapKey })
        
        // 创建瓦片集
        this.config.tilesetConfigs.forEach(tilesetConfig => {
          const tileset = this.map.addTilesetImage(
            tilesetConfig.name, 
            tilesetConfig.imageKey
          )
          if (tileset) {
            this.tilesets.set(tilesetConfig.name, tileset)
          } else {
            console.warn(`创建瓦片集失败: ${tilesetConfig.name}`)
          }
        })
        
        const tilesetsArray = Array.from(this.tilesets.values())
        
        // 优先使用配置中的图层定义；如果没有，回退到地图自身的图层数据
        if (this.config.layerConfigs && this.config.layerConfigs.length > 0) {
          this.config.layerConfigs.forEach(layerConfig => {
            const tilesetsForLayer = []
            if (Array.isArray(layerConfig.tilesetName)) {
              layerConfig.tilesetName.forEach(tsName => {
                if (this.tilesets.has(tsName)) {
                  tilesetsForLayer.push(this.tilesets.get(tsName))
                }
              })
            } else if (this.tilesets.has(layerConfig.tilesetName)) {
              tilesetsForLayer.push(this.tilesets.get(layerConfig.tilesetName))
            } else if (tilesetsArray.length > 0) {
              tilesetsForLayer.push(...tilesetsArray)
            }

            if (tilesetsForLayer.length > 0) {
              const layer = this.map.createLayer(layerConfig.name, tilesetsForLayer, 0, 0)
              if (layer) {
                if (layerConfig.visible !== undefined) layer.visible = layerConfig.visible
                if (layerConfig.alpha !== undefined) layer.alpha = layerConfig.alpha
                this.layers.set(layerConfig.name, { layer: layer, config: layerConfig })
              } else {
                console.warn(`创建图层 '${layerConfig.name}' 失败`)
              }
            } else {
              console.warn(`图层 '${layerConfig.name}' 的瓦片集未找到`)
            }
          })
        } else {
          // 回退：自动创建地图中的所有 tilelayer
          if (Array.isArray(this.map.layers)) {
            this.map.layers.forEach(ld => {
              if (ld.type === 'tilelayer') {
                const layer = this.map.createLayer(ld.name, tilesetsArray, 0, 0)
                if (layer) {
                  if (ld.visible !== undefined) layer.visible = ld.visible
                  if (ld.opacity !== undefined) layer.alpha = ld.opacity
                  this.layers.set(ld.name, { layer, config: { name: ld.name, visible: layer.visible, alpha: layer.alpha } })
                } else {
                  console.warn(`创建图层 '${ld.name}' 失败`)
                }
              }
            })
          }
        }
        
        return this
      }

      setupCamera() {
        const cameraConfig = this.config.cameraConfig
        this.scene.cameras.main.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels)
        this.scene.cameras.main.setZoom(cameraConfig.zoom)
        
        // 添加拖拽功能
        this.scene.input.on('pointermove', (pointer) => {
          if (!pointer.isDown) return
          this.scene.cameras.main.scrollX -= (pointer.x - pointer.prevPosition.x) / this.scene.cameras.main.zoom
          this.scene.cameras.main.scrollY -= (pointer.y - pointer.prevPosition.y) / this.scene.cameras.main.zoom
        })

        // 添加滚轮缩放
        this.scene.input.on('wheel', (pointer, gameObjects, deltaX, deltaY, deltaZ) => {
          const camera = this.scene.cameras.main
          const newZoom = deltaY > 0 ? camera.zoom * 0.95 : camera.zoom * 1.05
          camera.setZoom(Math.max(cameraConfig.minZoom, Math.min(cameraConfig.maxZoom, newZoom)))
        })

        return this
      }
      
      logMapInfo() {
        console.log('=== 地图信息 ===')
        console.log('地图尺寸:', this.map.width, 'x', this.map.height)
        console.log('瓦片尺寸:', this.map.tileWidth, 'x', this.map.tileHeight)
        console.log('像素尺寸:', this.map.widthInPixels, 'x', this.map.heightInPixels)
        console.log('图层数量:', this.layers.size)
        console.log('瓦片集数量:', this.tilesets.size)
      }
    }

    // 将UniversalMapLoader暴露到全局
    window.UniversalMapLoader = UniversalMapLoader

    onMounted(() => {
      loadMaps()
      loadAssets()
      loadCharacters()
    })

    return {
      currentTab,
      tabs,
      maps,
      assets,
      characters,
      selectedMapFile,
      selectedAssetFile,
      selectedCharacterFile,
      characterName,
      uploading,
      selectedPreviewMap,
      previewLoading,
      layerControls,
      statusMessages,
      previewContainer,
      mapFileInput,
      assetFileInput,
      characterFileInput,
      switchTab,
      showStatus,
      formatDate,
      handleImageError,
      handleMapFileSelect,
      handleAssetFileSelect,
      handleCharacterFileSelect,
      uploadMap,
      uploadAsset,
      uploadCharacter,
      loadMaps,
      loadAssets,
      loadCharacters,
      deleteMap,
      deleteAsset,
      deleteCharacter,
      loadCharacterSprite,
      playCharacterAnimation,
      toggleCharacterAnimation,
      setActiveMap,
      showMissingAssets,
      updatePreviewMapSelect,
      loadMapPreview,
      toggleLayer
    }
  }
}
</script>

<style scoped>
.admin-container {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
  background: #f0f2f5;
  color: #333;
  min-height: auto;
}

.admin-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  padding-bottom: 15px;
  border-bottom: 1px solid #e5e7eb;
}

.admin-header h1 {
  margin: 0;
  color: #1f2937;
  font-size: 24px;
}

.back-btn {
  padding: 8px 16px;
  background: #4f46e5;
  color: white;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
  transition: background-color 0.2s;
}

.back-btn:hover {
  background: #4338ca;
}

.tabs {
  display: flex;
  margin-bottom: 30px;
  border-bottom: 1px solid #e5e7eb;
}

.tab {
  padding: 15px 25px;
  background: transparent;
  color: #4a5568;
  border: none;
  border-bottom: 3px solid transparent;
  cursor: pointer;
  font-size: 16px;
  font-weight: 600;
  transition: all 0.2s ease;
}

.tab:hover {
  color: #1f2937;
  background: #f3f4f6;
}

.tab.active {
  color: #4f46e5;
  border-bottom-color: #4f46e5;
}

.tab-content {
  animation: fadeIn 0.3s ease;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}

.admin-section {
  background: #ffffff;
  padding: 25px;
  margin-bottom: 25px;
  border-radius: 12px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
}

.admin-section h3 {
  margin: 0 0 20px 0;
  color: #1f2937;
  font-size: 18px;
}

.upload-group {
  display: flex;
  gap: 15px;
  align-items: center;
  flex-wrap: wrap;
}

.upload-group input[type="file"],
.upload-group select {
  padding: 10px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  background: #ffffff;
  color: #333;
  font-size: 14px;
}

.upload-group input[type="file"]:focus,
.upload-group select:focus {
  outline: none;
  border-color: #4f46e5;
  box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.2);
}

.btn-primary, .btn-success, .btn-danger, .btn-warning {
  padding: 10px 20px;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
  transition: all 0.2s ease;
}

.btn-primary {
  background: #4f46e5;
  color: white;
}

.btn-primary:hover:not(:disabled) {
  background: #4338ca;
}

.btn-success {
  background: #10b981;
  color: white;
}

.btn-success:hover {
  background: #059669;
}

.btn-danger {
  background: #ef4444;
  color: white;
}

.btn-danger:hover {
  background: #dc2626;
}

.btn-warning {
  background: #f59e0b;
  color: white;
}

.btn-warning:hover {
  background: #d97706;
}

button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.file-list {
  display: grid;
  gap: 20px;
}

.file-item {
  background: #ffffff;
  padding: 20px;
  border-radius: 12px;
  border: 1px solid #e5e7eb;
  transition: all 0.2s ease;
}

.file-item:hover {
  border-color: #4f46e5;
  transform: translateY(-2px);
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1);
}

.file-item.active {
  border-color: #10b981;
  background: #f0fdf4;
}

.file-item h4 {
  margin: 0 0 15px 0;
  color: #1f2937;
  font-size: 16px;
}

.file-item.active h4 {
  color: #059669;
}

.file-info {
  margin: 8px 0;
  font-size: 14px;
  color: #4a5568;
}

.file-info.success {
  color: #10b981;
  font-weight: bold;
}

.file-info.error {
  color: #ef4444;
  font-weight: bold;
}

.file-actions {
  margin-top: 15px;
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.asset-preview {
  max-width: 200px;
  max-height: 150px;
  border-radius: 8px;
  margin: 10px 0;
  border: 1px solid #e5e7eb;
}

.preview-container {
  margin: 20px 0;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  overflow: hidden;
  background: #1e1e1e;
  min-height: 400px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.layer-controls {
  display: grid;
  gap: 10px;
}

.layer-controls .file-info {
  display: flex;
  align-items: center;
  gap: 10px;
}

.layer-controls input[type="checkbox"] {
  width: 18px;
  height: 18px;
}

.layer-controls label {
  cursor: pointer;
  user-select: none;
}

.loading {
  text-align: center;
  color: #7f8c8d;
  font-style: italic;
  padding: 40px;
}

.status-info {
  position: fixed;
  bottom: 20px;
  right: 20px;
  max-width: 400px;
  max-height: 300px;
  overflow-y: auto;
  background: #ffffff;
  border-radius: 12px;
  padding: 15px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  z-index: 1000;
}

.status-message {
  padding: 8px 12px;
  margin: 5px 0;
  border-radius: 6px;
  font-size: 13px;
  border-left: 4px solid #d1d5db;
}

.status-message.success {
  background: #f0fdf4;
  border-left-color: #10b981;
  color: #059669;
}

.status-message.error {
  background: #fef2f2;
  border-left-color: #ef4444;
  color: #dc2626;
}

.status-message.warning {
  background: #fffbeb;
  border-left-color: #f59e0b;
  color: #d97706;
}

.status-message.info {
  background: #eff6ff;
  border-left-color: #3b82f6;
  color: #2563eb;
}

.character-preview {
  max-width: 120px;
  max-height: 120px;
  border-radius: 8px;
  margin: 10px 0;
  border: 1px solid #e5e7eb;
  image-rendering: pixelated;
  background: #f8f9fa;
}

.preview-section {
  margin: 15px 0;
  padding: 10px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #f8f9fa;
}

.preview-section h5 {
  margin: 0 0 10px 0;
  color: #374151;
  font-size: 14px;
  font-weight: 600;
}

.animation-preview {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.animation-canvas {
  border: 1px solid #d1d5db;
  border-radius: 4px;
  background: #ffffff;
  image-rendering: pixelated;
}

.animation-controls {
  display: flex;
  gap: 10px;
  align-items: center;
}

.animation-controls select {
  padding: 5px 10px;
  border: 1px solid #d1d5db;
  border-radius: 4px;
  background: #ffffff;
  font-size: 12px;
}

.btn-sm {
  padding: 5px 10px;
  font-size: 12px;
}
</style>
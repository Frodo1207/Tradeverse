import Phaser from 'phaser';

/**
 * Phaser游戏引擎管理类
 * 负责游戏场景、渲染、精灵管理等
 */
// 创建一个Phaser场景类
class GameScene extends Phaser.Scene {
  constructor(phaserManager) {
    super({ key: 'GameScene' });
    this.phaserManager = phaserManager;
  }
  
  preload() {
    // 加载地图数据
    this.load.tilemapTiledJSON('map', 'http://localhost:9001/api/map');
    
    // 加载瓦片集图片
    this.load.image('tiles', 'http://localhost:9001/api/tileset');
    
    // 设置加载进度回调
    this.load.on('progress', (progress) => {
      console.log('加载进度:', Math.round(progress * 100) + '%');
    });
    
    // 新增：资源加载错误日志
    this.load.on('loaderror', (file) => {
      console.error('资源加载错误:', file?.key || file?.src || file);
    });
    
    // 新增：单个资源加载完成日志
    this.load.on('filecomplete', (key, type) => {
      console.log('资源加载完成:', key, type);
    });
    
    this.load.on('complete', () => {
      console.log('资源全部加载完成');
    });
  }
  
  create() {
    this.phaserManager.handleCreate(this);
  }
  
  update(time, delta) {
    this.phaserManager.handleUpdate(time, delta);
  }
}

export class PhaserManager {
  constructor(gameManager) {
    this.gameManager = gameManager;
    this.game = null;
    this.scene = null;
    this.player = null;
    this.map = null;
    this.walkLayer = null;
    this.torchLight = null;
    this.otherPlayerSprites = {};
    // 当前玩家精灵表key，用于动画命名空间
    this.currentSpritesheetKey = null;
    // 防止并发精灵替换的标志
    this.isReplacingSprite = false;
    
    // 添加一个变量来存储最后的移动方向
    this.lastMoveDirection = 'down'; // 默认为向下
    
    // 防止重复创建精灵的状态跟踪
    this.creatingSprites = new Set(); // 正在创建中的玩家ID
    this.spriteCreationPromises = new Map(); // 玩家ID -> Promise映射
    
    // 监听连接状态变化，清理精灵
    this.gameManager.addEventListener('onConnectionChange', (data) => {
      if (!data.connected) {
        // 连接断开时清理所有其他玩家精灵
        this.clearAllOtherPlayerSprites();
      }
    });
    
    // 监听游戏状态更新，同步其他玩家数据
    this.gameManager.addEventListener('onGameStateUpdate', (gameState) => {
      // 检查是否有玩家被移除，如果有则清理对应精灵
      for (const playerId in this.otherPlayerSprites) {
        if (!gameState.otherPlayers[playerId]) {
          this.removeOtherPlayerSprite(playerId);
        }
      }
    });
    
    // 监听照明变化（类内部）
    this.gameManager.addEventListener('onLightingChange', (cfg) => {
      this.applyLightingConfig(cfg);
    });
    
    // Phaser配置
    this.config = {
      type: Phaser.AUTO,
      width: 800,
      height: 600,
      parent: 'phaser-game',
      backgroundColor: '#2c3e50',
      scene: new GameScene(this),
      physics: {
        default: 'arcade',
        arcade: {
          gravity: { y: 0 },
          debug: false
        }
      },
      render: {
        pixelArt: true,
        antialias: false
      }
    };
  }
  
  /**
   * 初始化Phaser游戏
   */
  init(containerId) {
    this.config.parent = containerId;
    this.game = new Phaser.Game(this.config);
    return this.game;
  }
  
  /**
   * 处理Phaser场景创建
   */
  handleCreate(scene) {
    this.scene = scene;
    // 检测是否为 WebGL 渲染器，Canvas 模式不支持 Light2D
    const isWebGL = !!(scene.sys.game?.renderer && scene.sys.game.renderer.type === Phaser.WEBGL);
    if (isWebGL) {
      // 启用光照，并根据有效照明配置进行初始化
      scene.lights.enable();
      const effective = this.gameManager.getEffectiveLighting?.(this.gameManager.getGameState?.().roomId) || null;
      this.applyLightingConfig(effective);
    } else {
      console.warn('当前渲染器不支持 Light2D，跳过光照与管线设置');
    }
    
    // 创建地图
    this.map = scene.make.tilemap({ key: 'map' }); // 与原版client.html保持一致
    console.log('Tilemap 创建状态:', !!this.map, this.map?.width, this.map?.height);
    const tileset = this.map.addTilesetImage('t', 'tiles');
    console.log('Tileset 绑定结果:', !!tileset);
    
    // 创建图层
    const layer1 = this.map.createLayer('layer1', tileset, 0, 0);
    this.walkLayer = this.map.createLayer('walk', tileset, 0, 0);
    console.log('图层创建结果:', { layer1: !!layer1, walkLayer: !!this.walkLayer });
    
    // 设置图层深度与光照管线
    if (layer1) {
      layer1.setDepth(0);
      if (isWebGL) {
        layer1.setPipeline('Light2D');
      }
      // 扩大裁剪填充，避免摄像机边缘出现瓦片裁剪导致的闪烁
      layer1.setCullPadding(32, 32);
    }
    if (this.walkLayer) {
      this.walkLayer.setAlpha(0); // 隐藏walk图层，仅用于碰撞
      this.walkLayer.setDepth(1);
    }
    
    // 创建玩家精灵（先创建占位符，稍后根据角色更新）
    this.player = scene.add.graphics({ x: 200, y: 200 });
    this.player.fillStyle(0xff0000, 1);
    this.player.fillCircle(0, 0, 8);
    this.player.setDepth(10); // 提升渲染层级，与原版一致
    if (isWebGL) {
      this.player.setPipeline('Light2D');
    }
    
    // 监听游戏状态变化，当角色信息可用时更新玩家精灵
    this.gameManager.addEventListener('onGameStateUpdate', this.updatePlayerSprite.bind(this));
    
    // 启用物理系统
    scene.physics.add.existing(this.player);
    if (this.player.body) {
      this.player.body.setCollideWorldBounds(true);
      this.player.body.setSize(20, 20); // 与原版一致
    }
    
    // 设置相机跟随玩家
    scene.cameras.main.startFollow(this.player);
    scene.cameras.main.setZoom(1); // 与原版保持一致，避免缩放导致的闪烁
    scene.cameras.main.roundPixels = true; // 避免子像素抖动
    
    // 设置世界与摄像机边界为地图大小，防止越界导致闪烁
    const worldWidth = this.map.widthInPixels;
    const worldHeight = this.map.heightInPixels;
    scene.physics.world.setBounds(0, 0, worldWidth, worldHeight);
    scene.cameras.main.setBounds(0, 0, worldWidth, worldHeight);
    
    
    // 监听游戏管理器事件
    this.gameManager.addEventListener('onWelcome', this.handleWelcome.bind(this));
    this.gameManager.addEventListener('onPlayerUpdate', this.handlePlayerUpdate.bind(this));
    this.gameManager.addEventListener('onSnapshot', this.handleSnapshot.bind(this));
    
    console.log('Phaser场景创建完成');
  }
  
  /**
   * 更新玩家精灵为角色图像
   */
  updatePlayerSprite() {
    const player = this.gameManager.gameState.player;
    if (player.characterInfo && this.scene && this.player) {
      const characterImageUrl = `/uploads/characters/${player.characterFileName}`;
      const spritesheetKey = player.characterFileName + '_spritesheet';
      
      // 如果当前玩家精灵已经是目标精灵表，避免重复替换导致动画重置
      if (
        this.currentSpritesheetKey === spritesheetKey &&
        this.player.texture && this.player.texture.key === spritesheetKey
      ) {
        return; // 已经是正确的精灵，跳过更新
      }
      
      // 防止并发的精灵替换操作
      if (this.isReplacingSprite) {
        return;
      }
      this.isReplacingSprite = true;
      
      // 检查是否已经加载了这个角色精灵表
      if (!this.scene.textures.exists(spritesheetKey)) {
        // 动态加载角色精灵表
        this.scene.load.spritesheet(spritesheetKey, characterImageUrl, {
          frameWidth: player.characterInfo.frameWidth,
          frameHeight: player.characterInfo.frameHeight
        });
        this.scene.load.once('complete', () => {
          this.replacePlayerSprite(spritesheetKey, player.characterInfo);
          this.isReplacingSprite = false;
        });
        this.scene.load.start();
      } else {
        // 精灵表已存在，直接替换（仅当当前不是该精灵时）
        this.replacePlayerSprite(spritesheetKey, player.characterInfo);
        this.isReplacingSprite = false;
      }
    }
  }
  
  /**
   * 替换玩家精灵
   */
  replacePlayerSprite(spritesheetKey, characterInfo) {
    if (!this.player || !this.scene) return;
    
    // 保存当前位置和物理属性
    const currentX = this.player.x;
    const currentY = this.player.y;
    const hasBody = this.player.body;
    
    // 销毁旧的图形精灵
    if (this.player.destroy) {
      // 停止所有动画
      if (this.player.anims) {
        this.player.anims.stop();
      }
      // 设置为不可见
      this.player.setVisible(false);
      // 销毁精灵
      this.player.destroy();
    }
    // 立即清空引用，避免重复操作
    this.player = null;
    
    // 创建新的动画精灵
    this.player = this.scene.add.sprite(currentX, currentY, spritesheetKey);
    this.player.setDepth(10);
    this.player.setPipeline('Light2D');
    this.player.setScale(0.5); // 调整角色大小
    // 记录当前精灵表key
    this.currentSpritesheetKey = spritesheetKey;
    
    // 创建动画
    this.createPlayerAnimations(spritesheetKey, characterInfo);
    
    // 播放默认动画（静止状态）
    const idleAnim = characterInfo.animations.find(anim => anim.name.includes('idle')) || 
                     characterInfo.animations.find(anim => anim.name === 'down') ||
                     characterInfo.animations[0];
    if (idleAnim) {
      const idleKey = `${this.currentSpritesheetKey}:${idleAnim.name}`;
      if (this.scene.anims.exists(idleKey)) {
        this.player.play(idleKey);
      } else {
        // 如果没有动画，播放第一帧
        this.player.setFrame(idleAnim.startFrame || 0);
      }
    } else {
      // 如果没有动画，播放第一帧
      this.player.setFrame(0);
    }
    
    // 重新启用物理系统
    this.scene.physics.add.existing(this.player);
    if (this.player.body) {
      this.player.body.setCollideWorldBounds(true);
      this.player.body.setSize(20, 20);
    }
    
    // 重新设置相机跟随
    this.scene.cameras.main.startFollow(this.player);
    
    console.log('玩家精灵已更新为角色动画:', spritesheetKey);
  }
  
  /**
   * 创建玩家动画
   */
  createPlayerAnimations(spritesheetKey, characterInfo) {
    // 为每个动画配置创建Phaser动画
    console.log('创建角色动画，动画配置:', characterInfo.animations);
    characterInfo.animations.forEach(animConfig => {
      const animKey = `${spritesheetKey}:${animConfig.name}`;
      if (!this.scene.anims.exists(animKey)) {
        console.log('创建动画:', animKey, '帧范围:', animConfig.startFrame, '-', animConfig.endFrame);
        this.scene.anims.create({
          key: animKey,
          frames: this.scene.anims.generateFrameNumbers(spritesheetKey, {
            start: animConfig.startFrame,
            end: animConfig.endFrame
          }),
          frameRate: animConfig.frameRate,
          repeat: animConfig.loop ? -1 : 0
        });
      }
    });
  }
  
  /**
   * 播放移动动画
   */
  playMovementAnimation(moveX, moveY) {
    if (!this.player || !this.gameManager.gameState.player.characterInfo) return;
    
    const characterInfo = this.gameManager.gameState.player.characterInfo;
    let animationName = null;
    
    // 根据移动方向选择动画
    if (moveY < 0) { // 向上移动
      animationName = characterInfo.animations.find(anim => anim.name === 'up' || anim.name.includes('walk_up') || anim.name.includes('up'))?.name;
    } else if (moveY > 0) { // 向下移动
      animationName = characterInfo.animations.find(anim => anim.name === 'down' || anim.name.includes('walk_down') || anim.name.includes('down'))?.name;
    } else if (moveX < 0) { // 向左移动
      animationName = characterInfo.animations.find(anim => anim.name === 'left' || anim.name.includes('walk_left') || anim.name.includes('left'))?.name;
    } else if (moveX > 0) { // 向右移动
      animationName = characterInfo.animations.find(anim => anim.name === 'right' || anim.name.includes('walk_right') || anim.name.includes('right'))?.name;
    }
    
    // 如果找不到方向性动画，使用第一个动画作为默认
    if (!animationName && characterInfo.animations.length > 0) {
      animationName = characterInfo.animations[0].name;
    }
    
    // 播放动画（使用命名空间key）
    if (animationName && this.player.anims) {
      const animKey = `${this.currentSpritesheetKey}:${animationName}`;
      if (this.scene.anims.exists(animKey) && this.player.anims.currentAnim?.key !== animKey) {
        // 节流调试日志：仅在开发环境且动画键发生变化时打印，且每 500ms 最多一次
        if (import.meta.env.DEV) {
          const now = Date.now();
          if (this._lastAnimLogKey !== animKey || !this._lastAnimLogTs || now - this._lastAnimLogTs > 500) {
            console.debug('播放移动动画:', animKey);
            this._lastAnimLogKey = animKey;
            this._lastAnimLogTs = now;
          }
        }
        this.player.play(animKey);
      }
    }
  }
  
  /**
   * 播放静止动画
   */
  playIdleAnimation() {
    if (!this.player || !this.gameManager.gameState.player.characterInfo || !this.player.anims) return;

    const characterInfo = this.gameManager.gameState.player.characterInfo;
    const idleAnimName = this.lastMoveDirection;

    let animConfig = characterInfo.animations.find(anim => anim.name === idleAnimName);

    // 如果找不到，则使用默认的down动画的第一帧
    if (!animConfig) {
      animConfig = characterInfo.animations.find(anim => anim.name === 'down');
    }

    if (animConfig) {
      // 完全停止动画并清除动画状态
      this.player.anims.stop();
      this.player.anims.pause();
      // 设置静态帧
      this.player.setFrame(animConfig.startFrame);
      // 确保动画完全停止
      this.player.anims.setCurrentFrame(this.player.anims.currentFrame);
    }
  }
  
  /**
   * 处理Phaser更新循环
   */
  handleUpdate(time, delta) {
     if (!this.gameManager.gameState.connected || !this.player) return;
     
     // 客户端预测移动
     this.updateClientPrediction(delta);
     
     // 更新其他玩家精灵
     this.updateOtherPlayers();
     
     // 更新火把光源位置（使用预测位置确保同步）
     if (this.torchLight) {
       this.torchLight.x = Math.round(this.gameManager.prediction.x);
       this.torchLight.y = Math.round(this.gameManager.prediction.y);
       // 轻微的火把亮度呼吸效果，避免硬阴影造成的闪烁感
       const baseIntensity = 1.5;
       const flicker = Math.sin(time * 0.0021) * 0.05 + Math.cos(time * 0.0017) * 0.03;
       this.torchLight.setIntensity(baseIntensity + flicker);
     }
  }
  
  /**
   * 处理欢迎消息
   */
  handleWelcome(data) {
    if (this.player) {
      this.player.setPosition(data.x, data.y);
      if (this.player.body && typeof this.player.body.reset === 'function') {
        this.player.body.reset(data.x, data.y);
      }
      // 更新火把光源位置
      if (this.torchLight) {
        this.torchLight.x = data.x;
        this.torchLight.y = data.y;
      }
    }
  }
  
  /**
   * 处理玩家更新
   */
  handlePlayerUpdate(event) {
    if (event.type === 'self' && this.player) {
      // 服务器权威位置更新，使用插值平滑移动
      const serverPos = event.data;
      this.gameManager.serverPosition.x = serverPos.x;
      this.gameManager.serverPosition.y = serverPos.y;
      
      // 如果是第一次接收位置，直接设置
      if (this.gameManager.prediction.x === 0 && this.gameManager.prediction.y === 0) {
        this.gameManager.prediction.x = serverPos.x;
        this.gameManager.prediction.y = serverPos.y;
        this.player.setPosition(serverPos.x, serverPos.y);
      }
    }
  }
  
  /**
   * 处理游戏快照
   */
  handleSnapshot(data) {
    // 快照处理逻辑已在GameManager中处理
    // 这里主要用于触发其他玩家精灵的更新
  }
  
  /**
   * 客户端预测移动
   */
  updateClientPrediction(delta) {
    const inputState = this.gameManager.inputState;
    const gameState = this.gameManager.gameState;
    
    // 计算移动向量
    let moveX = 0;
    let moveY = 0;
    
    if (inputState.left) moveX -= 1;
    if (inputState.right) moveX += 1;
    if (inputState.up) moveY -= 1;
    if (inputState.down) moveY += 1;
    
    // 标准化对角线移动
    if (moveX !== 0 && moveY !== 0) {
      moveX *= 0.707; // 1/√2
      moveY *= 0.707;
    }
    
    // 应用移动（添加碰撞检测）
    if (moveX !== 0 || moveY !== 0) {
      const speed = this.gameManager.PLAYER_SPEED;
      const deltaSeconds = delta / 1000;
      
      const newX = this.gameManager.prediction.x + moveX * speed * deltaSeconds;
      const newY = this.gameManager.prediction.y + moveY * speed * deltaSeconds;
      
      // 检查新位置是否可移动
      if (this.canMoveToPosition(newX, newY)) {
        this.gameManager.prediction.x = newX;
        this.gameManager.prediction.y = newY;
      } else {
        // 尝试分别在X和Y方向移动
        if (this.canMoveToPosition(newX, this.gameManager.prediction.y)) {
          this.gameManager.prediction.x = newX;
        }
        if (this.canMoveToPosition(this.gameManager.prediction.x, newY)) {
          this.gameManager.prediction.y = newY;
        }
      }
      
      // 记录最后的移动方向
      if (moveY < 0) {
        this.lastMoveDirection = 'up';
      } else if (moveY > 0) {
        this.lastMoveDirection = 'down';
      } else if (moveX < 0) {
        this.lastMoveDirection = 'left';
      } else if (moveX > 0) {
        this.lastMoveDirection = 'right';
      }
      
      // 播放移动动画
      this.playMovementAnimation(moveX, moveY);
    } else {
      // 播放静止动画
      this.playIdleAnimation();
    }
    
    // 插值到服务器位置（只在有移动时进行）
    const timeSinceUpdate = Date.now() - this.gameManager.lastServerUpdate;
    if (timeSinceUpdate < 200 && (moveX !== 0 || moveY !== 0)) { // 只在角色移动时进行插值
      const distanceToServer = Math.sqrt(
        Math.pow(this.gameManager.serverPosition.x - this.gameManager.prediction.x, 2) +
        Math.pow(this.gameManager.serverPosition.y - this.gameManager.prediction.y, 2)
      );
      
      // 只有在移动且位置差距超过阈值时才进行插值
      if (distanceToServer > 0.75) {
        const factor = this.gameManager.INTERPOLATION_FACTOR;
        this.gameManager.prediction.x += (this.gameManager.serverPosition.x - this.gameManager.prediction.x) * factor;
        this.gameManager.prediction.y += (this.gameManager.serverPosition.y - this.gameManager.prediction.y) * factor;
      }
    }
    
    // 更新玩家精灵位置
    if (this.player) {
      this.player.setPosition(Math.round(this.gameManager.prediction.x), Math.round(this.gameManager.prediction.y));
    }
  }
  
  /**
   * 更新其他玩家精灵
   */
  updateOtherPlayers() {
    const otherPlayers = this.gameManager.gameState.otherPlayers;
    
    // 为新玩家创建精灵
    for (const [playerId, playerData] of Object.entries(otherPlayers)) {
      if (!this.otherPlayerSprites[playerId] && !this.creatingSprites.has(playerId)) {
        // 如果有角色ID，尝试创建角色精灵
        if (playerData.characterId) {
          const promise = this.createOtherPlayerCharacterSprite(playerId, playerData);
          this.spriteCreationPromises.set(playerId, promise);
        } else {
          // 创建默认的绿点精灵（同步创建，无需创建状态标记）
          this.createOtherPlayerDefaultSprite(playerId, playerData);
        }
      } else if (this.otherPlayerSprites[playerId]) {
        // 更新目标位置并使用插值平滑移动
        const playerSprite = this.otherPlayerSprites[playerId];
        const oldX = playerSprite.currentX;
        const oldY = playerSprite.currentY;
        
        playerSprite.targetX = playerData.x;
        playerSprite.targetY = playerData.y;
        
        // 插值移动到目标位置
        const interpolationFactor = 0.2;
        const distanceThreshold = 1.0; // 距离阈值，小于此值直接设置为目标位置
        
        const distanceX = Math.abs(playerSprite.targetX - playerSprite.currentX);
        const distanceY = Math.abs(playerSprite.targetY - playerSprite.currentY);
        
        // 如果距离很小，直接设置为目标位置，避免永远无法到达
        if (distanceX < distanceThreshold && distanceY < distanceThreshold) {
          playerSprite.currentX = playerSprite.targetX;
          playerSprite.currentY = playerSprite.targetY;
        } else {
          // 否则使用插值移动
          playerSprite.currentX += (playerSprite.targetX - playerSprite.currentX) * interpolationFactor;
          playerSprite.currentY += (playerSprite.targetY - playerSprite.currentY) * interpolationFactor;
        }
        
        // 计算移动方向并播放相应动画（仅对角色精灵）
        if (playerSprite.characterId && playerSprite.sprite.anims) {
          const moveX = playerSprite.currentX - oldX;
          const moveY = playerSprite.currentY - oldY;
          const moveThreshold = 0.5; // 移动阈值，避免微小移动触发动画
          
          if (Math.abs(moveX) > moveThreshold || Math.abs(moveY) > moveThreshold) {
            // 更新最后的移动方向
            if (Math.abs(moveY) > Math.abs(moveX)) {
              playerSprite.lastMoveDirection = moveY < 0 ? 'up' : 'down';
            } else if (Math.abs(moveX) > 0) {
              playerSprite.lastMoveDirection = moveX < 0 ? 'left' : 'right';
            }
            this.playOtherPlayerMovementAnimation(playerId, moveX, moveY);
          } else {
            this.playOtherPlayerIdleAnimation(playerId);
          }
        }
        
        // 更新精灵位置
        playerSprite.sprite.x = Math.round(playerSprite.currentX);
        playerSprite.sprite.y = Math.round(playerSprite.currentY);
        playerSprite.nameText.x = Math.round(playerSprite.currentX);
        playerSprite.nameText.y = Math.round(playerSprite.currentY - 20);
      }
    }
    
    // 移除已离开的玩家精灵
    for (const playerId in this.otherPlayerSprites) {
      if (!otherPlayers[playerId]) {
        this.removeOtherPlayerSprite(playerId);
      }
    }
    
    // 清理已离开玩家的创建状态
    for (const playerId of this.creatingSprites) {
      if (!otherPlayers[playerId]) {
        this.creatingSprites.delete(playerId);
        this.spriteCreationPromises.delete(playerId);
      }
    }
  }

  /**
   * 播放其他玩家移动动画
   */
  playOtherPlayerMovementAnimation(playerId, moveX, moveY) {
    const playerSprite = this.otherPlayerSprites[playerId];
    if (!playerSprite || !playerSprite.characterInfo || !playerSprite.sprite.anims) return;
    
    const characterInfo = playerSprite.characterInfo;
    let animationName = null;
    
    // 根据移动方向选择动画
    if (Math.abs(moveY) > Math.abs(moveX)) {
      // 垂直移动优先
      if (moveY < 0) { // 向上移动
        animationName = characterInfo.animations.find(anim => anim.name === 'up' || anim.name.includes('walk_up') || anim.name.includes('up'))?.name;
      } else { // 向下移动
        animationName = characterInfo.animations.find(anim => anim.name === 'down' || anim.name.includes('walk_down') || anim.name.includes('down'))?.name;
      }
    } else {
      // 水平移动优先
      if (moveX < 0) { // 向左移动
        animationName = characterInfo.animations.find(anim => anim.name === 'left' || anim.name.includes('walk_left') || anim.name.includes('left'))?.name;
      } else { // 向右移动
        animationName = characterInfo.animations.find(anim => anim.name === 'right' || anim.name.includes('walk_right') || anim.name.includes('right'))?.name;
      }
    }
    
    // 如果找不到方向性动画，使用第一个动画作为默认
    if (!animationName && characterInfo.animations.length > 0) {
      animationName = characterInfo.animations[0].name;
    }
    
    // 播放动画（使用命名空间key）
    if (animationName) {
      const animKey = `${playerSprite.spritesheetKey}:${animationName}`;
      if (this.scene.anims.exists(animKey) && playerSprite.sprite.anims.currentAnim?.key !== animKey) {
        // 创建动画（如果不存在）
        const animation = characterInfo.animations.find(anim => anim.name === animationName);
        if (animation && !this.scene.anims.exists(animKey)) {
          this.scene.anims.create({
            key: animKey,
            frames: this.scene.anims.generateFrameNumbers(playerSprite.spritesheetKey, {
              start: animation.startFrame,
              end: animation.endFrame
            }),
            frameRate: animation.frameRate || 8,
            repeat: animation.loop ? -1 : 0
          });
        }
        playerSprite.sprite.play(animKey);
      }
    }
  }
  
  /**
   * 播放其他玩家静止动画
   */
  playOtherPlayerIdleAnimation(playerId) {
    const playerSprite = this.otherPlayerSprites[playerId];
    if (!playerSprite || !playerSprite.characterInfo || !playerSprite.sprite.anims) return;

    const characterInfo = playerSprite.characterInfo;
    const idleAnimName = playerSprite.lastMoveDirection || 'down';

    let animConfig = characterInfo.animations.find(anim => anim.name === idleAnimName);

    // 如果找不到，则使用默认的down动画的第一帧
    if (!animConfig) {
      animConfig = characterInfo.animations.find(anim => anim.name === 'down') || characterInfo.animations[0];
    }

    if (animConfig) {
      // 完全停止动画并清除动画状态
      playerSprite.sprite.anims.stop();
      playerSprite.sprite.anims.pause();
      // 设置静态帧
      playerSprite.sprite.setFrame(animConfig.startFrame || 0);
      // 确保动画完全停止
      playerSprite.sprite.anims.setCurrentFrame(playerSprite.sprite.anims.currentFrame);
    }
  }
   
   /**
    * 为其他玩家创建动画
    */
   createOtherPlayerAnimations(spritesheetKey, characterInfo) {
     // 为每个动画创建Phaser动画
     characterInfo.animations.forEach(animation => {
       const animKey = `${spritesheetKey}:${animation.name}`;
       if (!this.scene.anims.exists(animKey)) {
         this.scene.anims.create({
           key: animKey,
           frames: this.scene.anims.generateFrameNumbers(spritesheetKey, {
             start: animation.startFrame,
             end: animation.endFrame
           }),
           frameRate: animation.frameRate || 8,
           repeat: animation.loop ? -1 : 0
         });
       }
     });
   }
 
   /**
    * 为其他玩家创建角色精灵
    */
  async createOtherPlayerCharacterSprite(playerId, playerData) {
    // 多重防护：检查是否已存在或正在创建
    if (this.otherPlayerSprites[playerId] || this.creatingSprites.has(playerId)) {
      console.log(`玩家 ${playerId} 精灵已存在或正在创建中，跳过`);
      return;
    }
    
    // 新增：标记正在创建，避免异步竞态导致创建失败
    this.creatingSprites.add(playerId);
    
    try {
      console.log(`开始为玩家 ${playerId} 创建角色精灵`);
      
      // 获取角色信息
      const response = await fetch('/api/admin/characters');
      const data = await response.json();
      const character = data.data.find(c => c.id === playerData.characterId);
      
      // 注意：这里不检查gameState.otherPlayers，因为在updateOtherPlayers调用时可能还未更新
      
      if (character) {
        const characterImageUrl = `/uploads/characters/${character.fileName}`;
        const spritesheetKey = character.fileName + '_other_' + playerId;
        
        // 检查是否已经加载了这个角色精灵表
        if (!this.scene.textures.exists(spritesheetKey)) {
          // 动态加载角色精灵表
          this.scene.load.spritesheet(spritesheetKey, characterImageUrl, {
            frameWidth: character.frameWidth,
            frameHeight: character.frameHeight
          });
          
          // 使用Promise包装异步加载
          await new Promise((resolve, reject) => {
            this.scene.load.once('complete', () => {
              // 修改：不再依赖 gameState.otherPlayers，只要仍未创建且创建标记存在就完成创建
              if (!this.otherPlayerSprites[playerId] && this.creatingSprites.has(playerId)) {
                this.finishCreateOtherPlayerSprite(playerId, playerData, spritesheetKey, character);
                console.log(`玩家 ${playerId} 角色精灵创建完成`);
              } else {
                console.log(`玩家 ${playerId} 状态已变化，取消精灵创建`);
              }
              resolve();
            });
            
            this.scene.load.once('loaderror', (event) => {
              console.error(`加载玩家 ${playerId} 角色资源失败:`, event);
              reject(new Error('资源加载失败'));
            });
            
            this.scene.load.start();
          });
        } else {
          // 精灵表已存在，直接创建
          if (this.creatingSprites.has(playerId) && !this.otherPlayerSprites[playerId]) {
            this.finishCreateOtherPlayerSprite(playerId, playerData, spritesheetKey, character);
            console.log(`玩家 ${playerId} 角色精灵创建完成（复用资源）`);
          }
        }
      } else {
        console.log(`找不到玩家 ${playerId} 的角色信息，创建默认精灵`);
        // 找不到角色信息，创建默认精灵
        this.createOtherPlayerDefaultSprite(playerId, playerData);
      }
    } catch (error) {
      console.error(`创建玩家 ${playerId} 角色精灵失败:`, error);
      // 出错时创建默认精灵
      this.createOtherPlayerDefaultSprite(playerId, playerData);
    } finally {
      // 无论成功还是失败，都要清理创建状态
      this.creatingSprites.delete(playerId);
      this.spriteCreationPromises.delete(playerId);
    }
  }

  /**
   * 完成其他玩家角色精灵创建
   */
  finishCreateOtherPlayerSprite(playerId, playerData, spritesheetKey, character) {
    // 多重检查：确保不重复创建且玩家仍在游戏中
    if (this.otherPlayerSprites[playerId]) {
      console.log(`玩家 ${playerId} 精灵已存在，跳过创建`);
      return;
    }
    
    // 注意：这里不检查gameState.otherPlayers，因为在异步加载过程中状态可能未同步
    
    console.log(`完成创建玩家 ${playerId} 的精灵`);
    // 创建角色精灵
    const otherPlayer = this.scene.add.sprite(playerData.x, playerData.y, spritesheetKey);
    otherPlayer.setDepth(10);
    otherPlayer.setPipeline('Light2D');
    otherPlayer.setScale(0.5); // 调整角色大小
    
    // 创建所有动画
    this.createOtherPlayerAnimations(spritesheetKey, character);
    
    // 播放默认动画（静止状态）
    const idleAnim = character.animations.find(anim => anim.name.includes('idle')) || 
                     character.animations.find(anim => anim.name === 'down') ||
                     character.animations[0];
    
    if (idleAnim) {
      const animKey = `${spritesheetKey}:${idleAnim.name}`;
      if (this.scene.anims.exists(animKey)) {
        otherPlayer.play(animKey);
      } else {
        otherPlayer.setFrame(idleAnim.startFrame || 0);
      }
    } else {
      otherPlayer.setFrame(0);
    }
    
    // 添加玩家名称标签（如果名称为空则显示玩家ID）
    const displayName = playerData.name || `玩家${playerId}`;
    const nameText = this.scene.add.text(0, -30, displayName, {
      fontSize: '12px',
      fill: '#ffffff',
      align: 'center'
    });
    nameText.setOrigin(0.5, 0.5);
    nameText.setDepth(11);
    
    this.otherPlayerSprites[playerId] = {
      sprite: otherPlayer,
      nameText: nameText,
      targetX: playerData.x,
      targetY: playerData.y,
      currentX: playerData.x,
      currentY: playerData.y,
      characterId: playerData.characterId,
      characterInfo: character,
      spritesheetKey: spritesheetKey
    };
  }

  /**
   * 为其他玩家创建默认精灵（绿点）
   */
  createOtherPlayerDefaultSprite(playerId, playerData) {
    // 防护：检查是否已存在
    if (this.otherPlayerSprites[playerId]) {
      console.log(`玩家 ${playerId} 默认精灵已存在，跳过创建`);
      return;
    }
    
    console.log(`创建玩家 ${playerId} 的默认精灵`);
    
    // 创建其他玩家的默认精灵（绿点）
    const otherPlayer = this.scene.add.graphics({ x: playerData.x, y: playerData.y });
    otherPlayer.fillStyle(0x00ff00, 1); // 绿色表示其他玩家
    otherPlayer.fillCircle(0, 0, 8);
    
    // 确保其他玩家在地图之上
    otherPlayer.setDepth(10);
    
    // 添加玩家名称标签（如果名称为空则显示玩家ID）
    const displayName = playerData.name || `玩家${playerId}`;
    const nameText = this.scene.add.text(0, -20, displayName, {
      fontSize: '12px',
      fill: '#ffffff',
      align: 'center'
    });
    nameText.setOrigin(0.5, 0.5);
    nameText.setDepth(11);
    
    this.otherPlayerSprites[playerId] = {
      sprite: otherPlayer,
      nameText: nameText,
      targetX: playerData.x,
      targetY: playerData.y,
      currentX: playerData.x,
      currentY: playerData.y
    };
    
    console.log(`玩家 ${playerId} 默认精灵创建完成`);
  }
  
  /**
   * 检查位置是否可移动
   */
  canMoveToPosition(x, y) {
    if (!this.map || !this.walkLayer) return true;
    
    const tileX = Math.floor(x / this.map.tileWidth);
    const tileY = Math.floor(y / this.map.tileHeight);
    
    // 检查边界
    if (tileX < 0 || tileX >= this.map.width || tileY < 0 || tileY >= this.map.height) {
      return false;
    }
    
    const tile = this.walkLayer.getTileAt(tileX, tileY);
    return tile !== null; // 与原版client.html保持一致
  }
  
  /**
   * 生成地图加载配置（根据上传的资源列表匹配 tileset.image）
   */
  generateMapConfig(mapData, assetsList) {
    const tilesetConfigs = [];
    if (mapData && Array.isArray(mapData.tilesets)) {
      mapData.tilesets.forEach(ts => {
        const imageName = ts.image ? ts.image.split('/').pop().toLowerCase() : '';
        let matched = null;
        if (imageName) {
          matched = (assetsList || []).find(a => a.fileName.toLowerCase().endsWith(imageName));
        }
        const imageKey = `tileset-${ts.name}`;
        tilesetConfigs.push({ name: ts.name, imageKey, fileName: matched ? matched.fileName : null });
      });
    }
    return {
      mapKey: 'custom-map',
      tilesetConfigs
    };
  }

  /**
   * 动态加载并切换到自定义地图
   */
  async loadCustomMap(mapData, assetsList) {
    if (!this.scene) throw new Error('Phaser 场景未就绪');

    // 移除现有的 Tilemap 图层，避免叠加
    this.scene.children.list.slice().forEach(go => {
      if (go && go.tilemapLayer) {
        go.destroy();
      }
    });
    this.map = null;
    this.walkLayer = null;

    const config = this.generateMapConfig(mapData, assetsList);

    // 动态加载瓦片集图片
    config.tilesetConfigs.forEach(tsc => {
      if (tsc.fileName) {
        this.scene.load.image(tsc.imageKey, `/uploads/assets/${tsc.fileName}`);
      }
    });

    // 等待图片加载完成
    await new Promise((resolve) => {
      this.scene.load.once('complete', resolve);
      this.scene.load.start();
    });

    // 写入地图数据到缓存
    this.scene.cache.tilemap.add(config.mapKey, { format: 1, data: mapData });

    // 创建新地图
    this.map = this.scene.make.tilemap({ key: config.mapKey });
    const tilesets = [];
    config.tilesetConfigs.forEach(tsc => {
      const ts = this.map.addTilesetImage(tsc.name, tsc.imageKey);
      if (ts) tilesets.push(ts);
    });

    // 创建所有 tile 图层（如果不知道具体绑定的 tileset，则传入全部 tilesets）
    if (Array.isArray(mapData.layers)) {
      mapData.layers.forEach(ld => {
        if (ld.type === 'tilelayer') {
          const layer = this.map.createLayer(ld.name, tilesets, 0, 0);
          if (layer) {
            if (ld.name === 'walk') {
              this.walkLayer = layer;
              layer.setAlpha(0);
              layer.setDepth(1);
            } else {
              layer.setDepth(0);
              layer.setPipeline('Light2D');
              layer.setCullPadding(32, 32);
            }
          }
        }
      });
    }

    // 更新世界与摄像机边界
    const worldWidth = this.map.widthInPixels;
    const worldHeight = this.map.heightInPixels;
    this.scene.physics.world.setBounds(0, 0, worldWidth, worldHeight);
    this.scene.cameras.main.setBounds(0, 0, worldWidth, worldHeight);
  }
  
  /**
   * 销毁Phaser游戏
   */
  /**
   * 应用照明配置（环境光与玩家点光）
   */
  applyLightingConfig(cfg) {
    if (!this.scene || !this.scene.lights) return;
    const mode = cfg?.mode || 'bright';
    const ambient = cfg?.ambientColor || [255, 255, 255];
    const playerLight = cfg?.playerLight || { enabled: false };
    
    // 环境光设置
    const ambientHex = ((ambient[0] & 0xff) << 16) | ((ambient[1] & 0xff) << 8) | (ambient[2] & 0xff);
    this.scene.lights.setAmbientColor(ambientHex);
    this.currentLightingMode = mode;
    
    // 玩家点光处理
    if (playerLight.enabled) {
      if (!this.torchLight) {
        this.torchLight = this.scene.lights.addLight(0, 0, playerLight.radius || 220, playerLight.intensity || 1.5);
      }
      const colorArr = playerLight.color || [255, 165, 0];
      const colorHex = ((colorArr[0] & 0xff) << 16) | ((colorArr[1] & 0xff) << 8) | (colorArr[2] & 0xff);
      this.torchLight.setColor(colorHex);
      if (typeof playerLight.radius === 'number') this.torchLight.setRadius(playerLight.radius);
      if (typeof playerLight.intensity === 'number') this.torchLight.setIntensity(playerLight.intensity);
    } else {
      if (this.torchLight) {
        this.scene.lights.removeLight(this.torchLight);
        this.torchLight = null;
      }
    }
    
    // 模式附加逻辑
    if (mode === 'bright') {
      // 明亮模式：如果未开启玩家点光，确保移除
      if (!playerLight.enabled && this.torchLight) {
        this.scene.lights.removeLight(this.torchLight);
        this.torchLight = null;
      }
    } else if (mode === 'dark') {
      // 暗黑模式：若未开启玩家点光，则提供默认光源
      if (!playerLight.enabled && !this.torchLight) {
        this.torchLight = this.scene.lights.addLight(0, 0, 200, 1.2);
      }
    }
  }
  /**
   * 清理所有其他玩家精灵
   */
  clearAllOtherPlayerSprites() {
    console.log('清理所有其他玩家精灵');
    
    // 清理所有精灵
    for (const playerId in this.otherPlayerSprites) {
      const playerSprite = this.otherPlayerSprites[playerId];
      if (playerSprite.sprite && !playerSprite.sprite.destroyed) {
        playerSprite.sprite.destroy();
      }
      if (playerSprite.nameText && !playerSprite.nameText.destroyed) {
        playerSprite.nameText.destroy();
      }
    }
    
    // 清理所有状态
    this.otherPlayerSprites = {};
    this.creatingSprites.clear();
    this.spriteCreationPromises.clear();
    
    console.log('所有其他玩家精灵已清理');
  }
  
  /**
   * 移除指定玩家的精灵
   */
  removeOtherPlayerSprite(playerId) {
    console.log(`移除玩家 ${playerId} 的精灵`);
    
    // 清理精灵对象
    if (this.otherPlayerSprites[playerId]) {
      const playerSprite = this.otherPlayerSprites[playerId];
      
      // 销毁精灵和文本
      if (playerSprite.sprite && !playerSprite.sprite.destroyed) {
        playerSprite.sprite.destroy();
      }
      if (playerSprite.nameText && !playerSprite.nameText.destroyed) {
        playerSprite.nameText.destroy();
      }
      
      delete this.otherPlayerSprites[playerId];
      console.log(`玩家 ${playerId} 精灵已清理`);
    }
    
    // 清理创建状态
    if (this.creatingSprites.has(playerId)) {
      this.creatingSprites.delete(playerId);
      console.log(`清理玩家 ${playerId} 的创建状态`);
    }
    
    // 清理创建Promise
    if (this.spriteCreationPromises.has(playerId)) {
      this.spriteCreationPromises.delete(playerId);
      console.log(`清理玩家 ${playerId} 的创建Promise`);
    }
  }

  destroy() {
    if (this.game) {
      this.game.destroy(true);
      this.game = null;
    }
    this.scene = null;
    this.player = null;
    this.map = null;
    this.walkLayer = null;
    this.torchLight = null;
    this.otherPlayerSprites = {};
  }
}

// 已移除类外部的重复照明代码，改为在类内部实现 applyLightingConfig() 与事件监听
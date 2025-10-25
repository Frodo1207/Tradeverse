var config = {
    type: Phaser.AUTO,
    width: 800,
    height: 600,
    physics: {
        default: 'arcade',
        arcade: {
            gravity: { y: 0 }
        }
    },
    scene: {
        preload: preload,
        create: create,
        update: update
    },
    render: {
        pixelArt: false,
        antialias: true
    }
};

var game = new Phaser.Game(config);
var player;
var cursors;
var map;
var walkLayer;
var torchLight;
var teleportPoints = []; // 传送点数组
var lastTeleportTime = 0; // 上次传送时间
var teleportCooldown = 1000; // 传送冷却时间（毫秒）
var monsters = []; // 怪物数组
var bullets = []; // 子弹数组

// 火把光源基础参数（使用正弦波动，无需额外状态变量）


function preload () {
    this.load.image('tiles', 't.png');
    this.load.tilemapTiledJSON('map', 'map1.tmj');
}

function create () {
    // 启用光照系统
    this.lights.enable();
    this.lights.setAmbientColor(0x404040); // 设置昏暗的环境光
    
    map = this.make.tilemap({ key: 'map' });
    // The first parameter is the name of the tileset in Tiled and the second is the key
    // of the preloaded image. We use the filename of the image as the tileset name.
    var tileset = map.addTilesetImage('t', 'tiles');
    var layer = map.createLayer('layer1', tileset, 0, 0);
    
    // 为主图层启用光照效果
    layer.setPipeline('Light2D');
    
    // 创建walk图层用于碰撞检测
    walkLayer = map.createLayer('walk', tileset, 0, 0);
    
    if (!layer) {
        console.error("Failed to create layer 'layer1'. Check layer name and tileset.");
    }
    
    if (!walkLayer) {
        console.error("Failed to create layer 'walk'. Check layer name and tileset.");
    } else {
        // 隐藏walk图层
        walkLayer.setAlpha(0);
    }

    // 找到第一个有效的walk瓦片作为出生点
    var spawnPoint = findValidSpawnPoint();
    
    // 创建玩家红点
    player = this.add.graphics({ x: spawnPoint.x, y: spawnPoint.y });
    player.fillStyle(0xff0000, 1);
    player.fillCircle(0, 0, 10); // 相对于玩家位置的圆心
    player.setPipeline('Light2D'); // 为玩家启用光照效果
    this.physics.add.existing(player);
    player.body.setCollideWorldBounds(true);
    player.body.setSize(20, 20); // 设置碰撞体大小

    // 创建火把光源跟随玩家
    torchLight = this.lights.addLight(spawnPoint.x, spawnPoint.y, 150)
        .setColor(0xffa500)
        .setIntensity(2);

    // 设置摄像机跟随玩家
    this.cameras.main.startFollow(player);
    this.cameras.main.setZoom(1);
    
    // 设置世界边界为地图大小
    this.physics.world.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
    this.cameras.main.setBounds(0, 0, map.widthInPixels, map.heightInPixels);

    cursors = this.input.keyboard.addKeys('W,A,S,D');
    
    // 生成两个传送点
    generateTeleportPoints.call(this);
    
    // 生成怪物
    generateMonsters.call(this);
    
    // 初始化血量显示与攻击按键
    attackKeys = this.input.keyboard.addKeys('J,K,L');
    healthText = this.add.text(16, 16, 'HP: ' + playerHealth + '/' + playerMaxHealth, { fontSize: '16px', color: '#ffffff' });
    healthText.setScrollFactor(0);
}

function update () {
    // 保存当前位置
    var currentX = player.x;
    var currentY = player.y;
    var speed = 200;
    var moveX = 0;
    var moveY = 0;

    // 检测按键输入
    if (cursors.A.isDown) {
        moveX = -speed;
    } else if (cursors.D.isDown) {
        moveX = speed;
    }

    if (cursors.W.isDown) {
        moveY = -speed;
    } else if (cursors.S.isDown) {
        moveY = speed;
    }

    // 计算目标位置
    var targetX = currentX + (moveX * this.game.loop.delta / 1000);
    var targetY = currentY + (moveY * this.game.loop.delta / 1000);

    // 分别检查X和Y轴方向的移动
    var canMoveX = moveX === 0 || canMoveToX(targetX, currentY);
    var canMoveY = moveY === 0 || canMoveToY(currentX, targetY);
    
    // 根据检测结果设置速度
    var velocityX = canMoveX ? moveX : 0;
    var velocityY = canMoveY ? moveY : 0;
    
    player.body.setVelocity(velocityX, velocityY);
    
    // 更新最后移动方向（用于攻击朝向）
    if (velocityX !== 0 || velocityY !== 0) {
        var len = Math.sqrt(velocityX * velocityX + velocityY * velocityY);
        lastMoveDirX = velocityX / len;
        lastMoveDirY = velocityY / len;
    }
    
    // 攻击输入与冷却
    var now = Date.now();
    if (attackKeys && attackKeys.J && attackKeys.J.isDown && (now - lastAttackTimes.j >= attackCooldowns.j)) {
        performBasicAttack.call(this);
        lastAttackTimes.j = now;
    }
    if (attackKeys && attackKeys.K && attackKeys.K.isDown && (now - lastAttackTimes.k >= attackCooldowns.k)) {
        performDaggerThrow.call(this);
        lastAttackTimes.k = now;
    }
    if (attackKeys && attackKeys.L && attackKeys.L.isDown && (now - lastAttackTimes.l >= attackCooldowns.l)) {
        performMissile.call(this);
        lastAttackTimes.l = now;
    }
    
    // 更新火把光源位置跟随玩家（使用平滑正弦波动模拟自然火焰）
    if (torchLight) {
        torchLight.x = player.x;
        torchLight.y = player.y;

        const time = this.time.now * 0.001; // 秒为单位
        const baseIntensity = 1.8;
        const baseRadius = 150;

        // 使用平滑的正弦与余弦混合波动
        const flicker = Math.sin(time * 2.1) * 0.05 + Math.cos(time * 1.7) * 0.03;
        const radiusFlicker = Math.sin(time * 1.3) * 5 + Math.cos(time * 2.5) * 3;

        torchLight.setIntensity(baseIntensity + flicker);
        torchLight.setRadius(baseRadius + radiusFlicker);
    }
    
    // 更新血量HUD
    if (healthText) {
        healthText.setText('HP: ' + playerHealth + '/' + playerMaxHealth);
    }
    
    // 检测传送点碰撞
    checkTeleportCollision.call(this);
    
    // 更新怪物AI
    updateMonsters.call(this);
    
    // 更新子弹
    updateBullets.call(this);
    
    // 更新玩家投掷物
    updatePlayerProjectiles.call(this);
}

// 检查X轴方向是否可以移动
function canMoveToX(targetX, currentY) {
    if (!walkLayer || !player || !player.body) return false;
    var inset = 1;
    var halfHeight = player.body.height / 2 - inset;
    
    // 取上下两点进行检测
    var top = walkLayer.getTileAtWorldXY(targetX, currentY - halfHeight);
    var bottom = walkLayer.getTileAtWorldXY(targetX, currentY + halfHeight);
    
    // 只要不是上下都被阻挡，就可以滑动
    return top !== null || bottom !== null;
}

// 检查Y轴方向是否可以移动
function canMoveToY(currentX, targetY) {
    if (!walkLayer || !player || !player.body) return false;
    var inset = 1;
    var halfWidth = player.body.width / 2 - inset;
    
    // 取左右两点进行检测
    var left = walkLayer.getTileAtWorldXY(currentX - halfWidth, targetY);
    var right = walkLayer.getTileAtWorldXY(currentX + halfWidth, targetY);
    
    // 只要不是左右都被阻挡，就可以滑动
    return left !== null || right !== null;
}

// 找到第一个有效的walk瓦片作为出生点
function findValidSpawnPoint() {
    if (!walkLayer || !map) {
        return { x: 100, y: 100 }; // 默认位置
    }
    
    // 遍历地图寻找第一个有效的walk瓦片
    for (var y = 0; y < map.height; y++) {
        for (var x = 0; x < map.width; x++) {
            var tile = walkLayer.getTileAt(x, y);
            if (tile !== null) {
                // 返回瓦片中心的世界坐标
                return {
                    x: x * map.tileWidth + map.tileWidth / 2,
                    y: y * map.tileHeight + map.tileHeight / 2
                };
            }
        }
    }
    
    // 如果没有找到有效瓦片，返回默认位置
    return { x: 100, y: 100 };
}

// 生成传送点
function generateTeleportPoints() {
    if (!walkLayer) return;
    
    var validTiles = [];
    
    // 收集所有有效的walk瓦片位置
    for (var y = 0; y < map.height; y++) {
        for (var x = 0; x < map.width; x++) {
            var tile = walkLayer.getTileAt(x, y);
            if (tile !== null) {
                validTiles.push({
                    x: (x * map.tileWidth) + (map.tileWidth / 2),
                    y: (y * map.tileHeight) + (map.tileHeight / 2)
                });
            }
        }
    }
    
    if (validTiles.length < 2) {
        console.error("Not enough valid tiles for teleport points");
        return;
    }
    
    // 随机选择两个不同的位置
    var index1 = Math.floor(Math.random() * validTiles.length);
    var index2;
    do {
        index2 = Math.floor(Math.random() * validTiles.length);
    } while (index2 === index1);
    
    // 创建传送点视觉效果
    var teleport1 = this.add.graphics({ x: validTiles[index1].x, y: validTiles[index1].y });
    teleport1.fillStyle(0x00ffff, 0.8); // 青色
    teleport1.fillCircle(0, 0, 15);
    teleport1.setPipeline('Light2D');
    
    var teleport2 = this.add.graphics({ x: validTiles[index2].x, y: validTiles[index2].y });
    teleport2.fillStyle(0xff00ff, 0.8); // 紫色
    teleport2.fillCircle(0, 0, 15);
    teleport2.setPipeline('Light2D');
    
    // 为传送点添加光源效果
    this.lights.addLight(validTiles[index1].x, validTiles[index1].y, 100)
        .setColor(0x00ffff)
        .setIntensity(1.5);
        
    this.lights.addLight(validTiles[index2].x, validTiles[index2].y, 100)
        .setColor(0xff00ff)
        .setIntensity(1.5);
    
    // 存储传送点信息
    teleportPoints = [
        {
            x: validTiles[index1].x,
            y: validTiles[index1].y,
            graphic: teleport1,
            targetIndex: 1 // 传送到第二个点
        },
        {
            x: validTiles[index2].x,
            y: validTiles[index2].y,
            graphic: teleport2,
            targetIndex: 0 // 传送到第一个点
        }
     ];
}

// 生成怪物
function generateMonsters() {
    if (!walkLayer) return;
    
    var validTiles = [];
    
    // 收集所有有效的walk瓦片位置
    for (var y = 0; y < map.height; y++) {
        for (var x = 0; x < map.width; x++) {
            var tile = walkLayer.getTileAt(x, y);
            if (tile !== null) {
                var worldX = (x * map.tileWidth) + (map.tileWidth / 2);
                var worldY = (y * map.tileHeight) + (map.tileHeight / 2);
                
                // 确保怪物不会生成在玩家附近
                var distanceToPlayer = Math.sqrt(
                    Math.pow(worldX - player.x, 2) + 
                    Math.pow(worldY - player.y, 2)
                );
                
                if (distanceToPlayer > 150) {
                    validTiles.push({ x: worldX, y: worldY });
                }
            }
        }
    }
    
    if (validTiles.length === 0) {
        console.error("No valid tiles for monster spawn");
        return;
    }
    
    // 随机选择一个位置生成怪物
    var spawnIndex = Math.floor(Math.random() * validTiles.length);
    var spawnPos = validTiles[spawnIndex];
    
    // 创建怪物视觉效果
    var monster = this.add.graphics({ x: spawnPos.x, y: spawnPos.y });
    monster.fillStyle(0xff4444, 1); // 红色
    monster.fillCircle(0, 0, 12); // 比玩家稍大
    monster.setPipeline('Light2D');
    
    // 为怪物添加物理体
    this.physics.add.existing(monster);
    monster.body.setCollideWorldBounds(true);
    monster.body.setSize(24, 24);
    
    // 为怪物添加红色光源并保存引用
    var monsterLight = this.lights.addLight(spawnPos.x, spawnPos.y, 80)
        .setColor(0xff4444)
        .setIntensity(1.2);
    
    // 怪物AI属性
    var monsterData = {
        graphic: monster,
        x: spawnPos.x,
        y: spawnPos.y,
        originalX: spawnPos.x, // 原始位置
        originalY: spawnPos.y,
        light: monsterLight, // 保存光源引用
        state: 'idle', // idle, chase, attack
        detectionRange: 120, // 检测范围
        attackRange: 100, // 攻击范围
        patrolRange: 50, // 巡逻范围
        speed: 80,
        lastShotTime: 0,
        shotCooldown: 1500, // 射击冷却时间
        health: 3
    };
    
    monsters.push(monsterData);
}

// 检测传送点碰撞
function checkTeleportCollision() {
    if (!player || teleportPoints.length < 2) return;
    
    var currentTime = Date.now();
    // 检查冷却时间
    if (currentTime - lastTeleportTime < teleportCooldown) {
        return;
    }
    
    var playerX = player.x;
    var playerY = player.y;
    var teleportRadius = 25; // 传送触发距离
    
    for (var i = 0; i < teleportPoints.length; i++) {
        var teleport = teleportPoints[i];
        var distance = Math.sqrt(
            Math.pow(playerX - teleport.x, 2) + 
            Math.pow(playerY - teleport.y, 2)
        );
        
        if (distance < teleportRadius) {
            // 传送到目标点
            var targetTeleport = teleportPoints[teleport.targetIndex];
            
            // 计算传送目标位置，稍微偏移避免立即再次触发
            var offsetX = (targetTeleport.x > playerX) ? -30 : 30;
            var offsetY = (targetTeleport.y > playerY) ? -30 : 30;
            
            player.x = targetTeleport.x + offsetX;
            player.y = targetTeleport.y + offsetY;
            
            // 更新火把光源位置
            if (torchLight) {
                torchLight.x = player.x;
                torchLight.y = player.y;
            }
            
            // 记录传送时间
            lastTeleportTime = currentTime;
            
            // 添加传送效果（可选）
            console.log("传送到位置: (" + player.x + ", " + player.y + ")");
            
            break; // 避免同时触发多个传送点
     }
 }
}

// 更新怪物AI
function updateMonsters() {
    if (!player || monsters.length === 0) return;
    
    var currentTime = Date.now();
    
    for (var i = 0; i < monsters.length; i++) {
        var monster = monsters[i];
        if (!monster.graphic || !monster.graphic.body) continue;
        
        // 计算与玩家的距离
        var distanceToPlayer = Math.sqrt(
            Math.pow(player.x - monster.x, 2) + 
            Math.pow(player.y - monster.y, 2)
        );
        
        // 计算与原始位置的距离
        var distanceToOrigin = Math.sqrt(
            Math.pow(monster.x - monster.originalX, 2) + 
            Math.pow(monster.y - monster.originalY, 2)
        );
        
        // 优化状态机逻辑 - 一旦发现玩家就持续追踪
        if (monster.hasSeenPlayer === undefined) {
            monster.hasSeenPlayer = false;
        }
        
        // 如果在检测范围内看到玩家，标记为已发现
        if (distanceToPlayer <= monster.detectionRange) {
            monster.hasSeenPlayer = true;
            monster.lastSeenTime = currentTime;
        }
        
        // 如果已经发现玩家，继续追踪一段时间（5秒）
        var lostPlayerTime = 5000; // 5秒后才停止追踪
        var shouldChasePlayer = monster.hasSeenPlayer && 
            (distanceToPlayer <= monster.detectionRange * 1.5 || 
             currentTime - monster.lastSeenTime < lostPlayerTime);
        
        if (shouldChasePlayer) {
            if (distanceToPlayer <= monster.attackRange) {
                monster.state = 'attack';
            } else {
                monster.state = 'chase';
            }
        } else if (distanceToOrigin > monster.patrolRange) {
            monster.state = 'return';
            // 返回原位时重置追踪状态
            if (distanceToOrigin <= 5) {
                monster.hasSeenPlayer = false;
            }
        } else {
            monster.state = 'idle';
            monster.hasSeenPlayer = false;
        }
        
        // 执行对应状态的行为
        switch (monster.state) {
            case 'idle':
                monster.graphic.body.setVelocity(0, 0);
                break;
                
            case 'chase':
                // 追踪玩家
                var dirX = player.x - monster.x;
                var dirY = player.y - monster.y;
                var distance = Math.sqrt(dirX * dirX + dirY * dirY);
                
                if (distance > 0) {
                    var normalizedX = (dirX / distance) * monster.speed;
                    var normalizedY = (dirY / distance) * monster.speed;
                    
                    // 直接设置速度，让物理引擎处理移动
                     monster.graphic.body.setVelocity(normalizedX, normalizedY);
                }
                break;
                
            case 'attack':
                // 停止移动并攻击
                monster.graphic.body.setVelocity(0, 0);
                
                // 射击逻辑
                if (currentTime - monster.lastShotTime > monster.shotCooldown) {
                    shootBullet.call(this, monster, player.x, player.y);
                    monster.lastShotTime = currentTime;
                }
                break;
                
            case 'return':
                // 返回原始位置
                var returnDirX = monster.originalX - monster.x;
                var returnDirY = monster.originalY - monster.y;
                var returnDistance = Math.sqrt(returnDirX * returnDirX + returnDirY * returnDirY);
                
                if (returnDistance > 5) {
                    var returnNormalizedX = (returnDirX / returnDistance) * monster.speed * 0.7;
                    var returnNormalizedY = (returnDirY / returnDistance) * monster.speed * 0.7;
                    
                    // 直接设置返回速度
                     monster.graphic.body.setVelocity(returnNormalizedX, returnNormalizedY);
                } else {
                    monster.graphic.body.setVelocity(0, 0);
                }
                break;
        }
        
        // 更新怪物位置记录
        monster.x = monster.graphic.x;
        monster.y = monster.graphic.y;
        
        // 更新怪物光源位置（使用setPosition确保立即生效）
        if (monster.light) {
            monster.light.setPosition(monster.x, monster.y);
            // 可选：距离过远时降低强度，避免性能问题
            var distToPlayer = Math.sqrt(Math.pow(player.x - monster.x, 2) + Math.pow(player.y - monster.y, 2));
            monster.light.setIntensity(distToPlayer < 300 ? 1.2 : 0);
        }
    }
}

// 射击子弹
function shootBullet(monster, targetX, targetY) {
    // 计算射击方向
    var dirX = targetX - monster.x;
    var dirY = targetY - monster.y;
    var distance = Math.sqrt(dirX * dirX + dirY * dirY);
    
    if (distance === 0) return;
    
    var bulletSpeed = 200;
    var normalizedX = (dirX / distance) * bulletSpeed;
    var normalizedY = (dirY / distance) * bulletSpeed;
    
    // 创建子弹视觉效果
    var bullet = this.add.graphics({ x: monster.x, y: monster.y });
    bullet.fillStyle(0xffff00, 1); // 黄色子弹
    bullet.fillCircle(0, 0, 3);
    // 不使用Light2D pipeline，避免影响光照
    
    // 为子弹添加物理体
    this.physics.add.existing(bullet);
    bullet.body.setSize(6, 6);
    bullet.body.setVelocity(normalizedX, normalizedY);
    
    // 子弹数据（添加追踪能力）
    var bulletData = {
        graphic: bullet,
        damage: 1,
        lifeTime: 3000, // 3秒后消失
        createdTime: Date.now(),
        isHoming: true, // 追踪弹
        homingStrength: 0.8, // 追踪强度
        speed: bulletSpeed
    };
    
    bullets.push(bulletData);
    
    console.log("怪物发射子弹!");
}

// 更新子弹
function updateBullets() {
    var currentTime = Date.now();
    
    for (var i = bullets.length - 1; i >= 0; i--) {
        var bullet = bullets[i];
        
        // 检查子弹生命周期
        if (currentTime - bullet.createdTime > bullet.lifeTime) {
            bullet.graphic.destroy();
            bullets.splice(i, 1);
            continue;
        }
        
        // 追踪逻辑：子弹自动调整方向朝向玩家
        if (bullet.isHoming && bullet.graphic && bullet.graphic.body && player) {
            var bulletX = bullet.graphic.x;
            var bulletY = bullet.graphic.y;
            
            // 计算朝向玩家的方向
            var toPlayerX = player.x - bulletX;
            var toPlayerY = player.y - bulletY;
            var distanceToPlayer = Math.sqrt(toPlayerX * toPlayerX + toPlayerY * toPlayerY);
            
            if (distanceToPlayer > 0) {
                // 标准化方向向量
                var targetDirX = toPlayerX / distanceToPlayer;
                var targetDirY = toPlayerY / distanceToPlayer;
                
                // 获取当前速度方向
                var currentVelX = bullet.graphic.body.velocity.x;
                var currentVelY = bullet.graphic.body.velocity.y;
                var currentSpeed = Math.sqrt(currentVelX * currentVelX + currentVelY * currentVelY);
                
                if (currentSpeed > 0) {
                    var currentDirX = currentVelX / currentSpeed;
                    var currentDirY = currentVelY / currentSpeed;
                    
                    // 使用线性插值平滑转向
                    var lerpFactor = bullet.homingStrength * 0.05; // 每帧转向强度
                    var newDirX = currentDirX + (targetDirX - currentDirX) * lerpFactor;
                    var newDirY = currentDirY + (targetDirY - currentDirY) * lerpFactor;
                    
                    // 重新标准化并应用速度
                    var newDirLength = Math.sqrt(newDirX * newDirX + newDirY * newDirY);
                    if (newDirLength > 0) {
                        newDirX /= newDirLength;
                        newDirY /= newDirLength;
                        
                        bullet.graphic.body.setVelocity(
                            newDirX * bullet.speed,
                            newDirY * bullet.speed
                        );
                    }
                }
            }
        }
        
        // 检查子弹是否击中玩家
        if (bullet.graphic && bullet.graphic.body && player && player.body) {
            var distance = Math.sqrt(
                Math.pow(bullet.graphic.x - player.x, 2) + 
                Math.pow(bullet.graphic.y - player.y, 2)
            );
            
            if (distance < 15) {
                // 击中玩家
                console.log('玩家被击中!');
                
                // 扣除玩家血量
                playerHealth = Math.max(0, playerHealth - bullet.damage);
                if (healthText) {
                    healthText.setText('HP: ' + playerHealth + '/' + playerMaxHealth);
                }
                
                if (playerHealth <= 0) {
                    console.log('玩家死亡');
                    // 简单处理：将玩家传送回出生点并恢复血量
                    var respawn = findValidSpawnPoint();
                    player.x = respawn.x;
                    player.y = respawn.y;
                    if (torchLight) { torchLight.x = player.x; torchLight.y = player.y; }
                    playerHealth = playerMaxHealth;
                    if (healthText) {
                        healthText.setText('HP: ' + playerHealth + '/' + playerMaxHealth);
                    }
                }
                
                // 销毁子弹
                bullet.graphic.destroy();
                bullets.splice(i, 1);
                continue;
            }
        }
        
        // 检查子弹是否撞墙
        if (bullet.graphic && bullet.graphic.body) {
            var bulletX = bullet.graphic.x;
            var bulletY = bullet.graphic.y;
            
            if (!canMoveToX(bulletX, bulletY) || !canMoveToY(bulletX, bulletY)) {
                // 撞墙，销毁子弹
                bullet.graphic.destroy();
                bullets.splice(i, 1);
            }
        }
    }
}

// 玩家数值与武器系统
var playerMaxHealth = 5;
var playerHealth = playerMaxHealth;
var healthText; // 血量显示
var attackKeys; // J/K/L 按键
var lastMoveDirX = 1, lastMoveDirY = 0; // 玩家最后移动方向
var attackCooldowns = { j: 400, k: 800, l: 2500 }; // 毫秒
var lastAttackTimes = { j: 0, k: 0, l: 0 };
var playerProjectiles = []; // 玩家投掷物（飞镖/导弹）

function update () {
    // 保存当前位置
    var currentX = player.x;
    var currentY = player.y;
    var speed = 200;
    var moveX = 0;
    var moveY = 0;

    // 检测按键输入
    if (cursors.A.isDown) {
        moveX = -speed;
    } else if (cursors.D.isDown) {
        moveX = speed;
    }

    if (cursors.W.isDown) {
        moveY = -speed;
    } else if (cursors.S.isDown) {
        moveY = speed;
    }

    // 计算目标位置
    var targetX = currentX + (moveX * this.game.loop.delta / 1000);
    var targetY = currentY + (moveY * this.game.loop.delta / 1000);

    // 分别检查X和Y轴方向的移动
    var canMoveX = moveX === 0 || canMoveToX(targetX, currentY);
    var canMoveY = moveY === 0 || canMoveToY(currentX, targetY);
    
    // 根据检测结果设置速度
    var velocityX = canMoveX ? moveX : 0;
    var velocityY = canMoveY ? moveY : 0;
    
    player.body.setVelocity(velocityX, velocityY);
    
    // 更新最后移动方向（用于攻击朝向）
    if (velocityX !== 0 || velocityY !== 0) {
        var len = Math.sqrt(velocityX * velocityX + velocityY * velocityY);
        lastMoveDirX = velocityX / len;
        lastMoveDirY = velocityY / len;
    }

    // 攻击输入与冷却
    var now = Date.now();
    if (attackKeys && attackKeys.J && attackKeys.J.isDown && (now - lastAttackTimes.j >= attackCooldowns.j)) {
        performBasicAttack.call(this);
        lastAttackTimes.j = now;
    }
    if (attackKeys && attackKeys.K && attackKeys.K.isDown && (now - lastAttackTimes.k >= attackCooldowns.k)) {
        performDaggerThrow.call(this);
        lastAttackTimes.k = now;
    }
    if (attackKeys && attackKeys.L && attackKeys.L.isDown && (now - lastAttackTimes.l >= attackCooldowns.l)) {
        performMissile.call(this);
        lastAttackTimes.l = now;
    }
    
    // 更新火把光源位置跟随玩家（固定光照强度，避免技能释放时闪烁）
    if (torchLight) {
        torchLight.x = player.x;
        torchLight.y = player.y;
        
        // 保持稳定的光照强度和半径
        torchLight.setIntensity(1.8);
        torchLight.setRadius(150);
    }

    // 更新血量HUD
    if (healthText) {
        healthText.setText('HP: ' + playerHealth + '/' + playerMaxHealth);
    }
    
    // 检测传送点碰撞
    checkTeleportCollision.call(this);
    
    // 更新怪物AI
    updateMonsters.call(this);
    
    // 更新子弹
    updateBullets.call(this);
    
    // 更新玩家投掷物
    updatePlayerProjectiles.call(this);
}


// 玩家攻击：基础近战（J）
function performBasicAttack() {
    // 攻击方向：使用最后移动方向
    var dirX = lastMoveDirX;
    var dirY = lastMoveDirY;
    var attackRange = 22; // 距离玩家的偏移
    var hitRadius = 18;   // 近战命中半径
    var hitX = player.x + dirX * attackRange;
    var hitY = player.y + dirY * attackRange;
    
    // 视觉效果：短暂的白色斩击圈
    var slash = this.add.graphics({ x: hitX, y: hitY });
    slash.fillStyle(0xffffff, 0.9);
    slash.fillCircle(0, 0, hitRadius);
    // 不使用Light2D pipeline，避免影响光照
    
    // 计算命中怪物
    for (var i = monsters.length - 1; i >= 0; i--) {
        var m = monsters[i];
        var d = Math.sqrt(Math.pow(m.x - hitX, 2) + Math.pow(m.y - hitY, 2));
        if (d <= hitRadius + 6) { // 怪物半径约12，取一半6做近似
            applyDamageToMonster(i, 1);
        }
    }
    
    // 斩击效果短暂存在
    setTimeout(function(){ slash.destroy(); }, 120);
}

// 玩家攻击：飞镖（K）
function performDaggerThrow() {
    var speed = 300;
    var dirX = lastMoveDirX;
    var dirY = lastMoveDirY;
    var len = Math.sqrt(dirX * dirX + dirY * dirY) || 1;
    var vx = speed * dirX / len;
    var vy = speed * dirY / len;
    
    var dagger = this.add.graphics({ x: player.x, y: player.y });
    dagger.fillStyle(0x00ffcc, 1);
    dagger.fillCircle(0, 0, 3);
    // 不使用Light2D pipeline，避免影响光照
    this.physics.add.existing(dagger);
    dagger.body.setSize(6, 6);
    dagger.body.setVelocity(vx, vy);
    
    playerProjectiles.push({
        type: 'dagger',
        graphic: dagger,
        damage: 1,
        lifeTime: 2000,
        createdTime: Date.now()
    });
}

// 玩家攻击：导弹（L）
function performMissile() {
    var speed = 220;
    var dirX = lastMoveDirX;
    var dirY = lastMoveDirY;
    var len = Math.sqrt(dirX * dirX + dirY * dirY) || 1;
    var vx = speed * dirX / len;
    var vy = speed * dirY / len;
    
    var missile = this.add.graphics({ x: player.x, y: player.y });
    missile.fillStyle(0xffaa00, 1);
    missile.fillCircle(0, 0, 6);
    // 不使用Light2D pipeline，避免影响光照
    this.physics.add.existing(missile);
    missile.body.setSize(12, 12);
    missile.body.setVelocity(vx, vy);
    
    playerProjectiles.push({
        type: 'missile',
        graphic: missile,
        damage: 2,
        lifeTime: 3000,
        createdTime: Date.now()
    });
}

function spawnExplosionEffect(x, y, radius) {
    var boom = this.add.graphics({ x: x, y: y });
    boom.fillStyle(0xff6600, 0.5);
    boom.fillCircle(0, 0, radius);
    // 不使用Light2D pipeline，避免影响光照
    setTimeout(function(){ boom.destroy(); }, 200);
}

// 更新玩家投掷物（飞镖/导弹）
function updatePlayerProjectiles() {
    var now = Date.now();
    for (var i = playerProjectiles.length - 1; i >= 0; i--) {
        var p = playerProjectiles[i];
        var g = p.graphic;
        if (!g) { playerProjectiles.splice(i, 1); continue; }
        
        // 生命周期
        if (now - p.createdTime > p.lifeTime) {
            if (p.type === 'missile') {
                // 生命周期到期也爆炸
                spawnExplosionEffect.call(this, g.x, g.y, 60);
                // 对附近怪物造成伤害
                for (var mi = monsters.length - 1; mi >= 0; mi--) {
                    var m = monsters[mi];
                    var d = Math.sqrt(Math.pow(m.x - g.x, 2) + Math.pow(m.y - g.y, 2));
                    if (d <= 60) applyDamageToMonster(mi, p.damage);
                }
            }
            g.destroy();
            playerProjectiles.splice(i, 1);
            continue;
        }
        
        // 碰墙
        var px = g.x, py = g.y;
        if (!canMoveToX(px, py) || !canMoveToY(px, py)) {
            if (p.type === 'missile') {
                spawnExplosionEffect.call(this, px, py, 60);
                for (var mi2 = monsters.length - 1; mi2 >= 0; mi2--) {
                    var m2 = monsters[mi2];
                    var d2 = Math.sqrt(Math.pow(m2.x - px, 2) + Math.pow(m2.y - py, 2));
                    if (d2 <= 60) applyDamageToMonster(mi2, p.damage);
                }
            }
            g.destroy();
            playerProjectiles.splice(i, 1);
            continue;
        }
        
        // 命中怪物
        for (var j = monsters.length - 1; j >= 0; j--) {
            var m3 = monsters[j];
            var d3 = Math.sqrt(Math.pow(m3.x - g.x, 2) + Math.pow(m3.y - g.y, 2));
            var hitDist = p.type === 'missile' ? 10 : 12; // 导弹更大一些
            if (d3 <= hitDist) {
                if (p.type === 'missile') {
                    spawnExplosionEffect.call(this, g.x, g.y, 60);
                    for (var mk = monsters.length - 1; mk >= 0; mk--) {
                        var m4 = monsters[mk];
                        var de = Math.sqrt(Math.pow(m4.x - g.x, 2) + Math.pow(m4.y - g.y, 2));
                        if (de <= 60) applyDamageToMonster(mk, p.damage);
                    }
                } else {
                    applyDamageToMonster(j, p.damage);
                }
                g.destroy();
                playerProjectiles.splice(i, 1);
                break;
            }
        }
    }
}

function applyDamageToMonster(index, damage) {
    if (index < 0 || index >= monsters.length) return;
    var m = monsters[index];
    m.health = Math.max(0, (m.health || 3) - damage);
    if (m.health <= 0) {
        removeMonsterAt(index);
    }
}

function removeMonsterAt(index) {
    var m = monsters[index];
    if (!m) return;
    if (m.graphic) m.graphic.destroy();
    if (m.light) {
        // 移除光源（Phaser Lights没有destroy方法，通常移除引用即可，或将强度设为0）
        m.light.setIntensity(0);
    }
    monsters.splice(index, 1);
}
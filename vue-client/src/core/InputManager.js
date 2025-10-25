/**
 * 输入管理类
 * 负责键盘输入处理和输入状态管理
 */
export class InputManager {
  constructor(gameManager) {
    this.gameManager = gameManager;
    this.keyMappings = {
      // WASD键
      'KeyW': 'up',
      'KeyS': 'down',
      'KeyA': 'left',
      'KeyD': 'right',
      // 箭头键
      'ArrowUp': 'up',
      'ArrowDown': 'down',
      'ArrowLeft': 'left',
      'ArrowRight': 'right'
    };
    
    this.setupEventListeners();
  }
  
  /**
   * 设置键盘事件监听器
   */
  setupEventListeners() {
    document.addEventListener('keydown', this.handleKeyDown.bind(this));
    document.addEventListener('keyup', this.handleKeyUp.bind(this));
  }
  
  /**
   * 处理按键按下事件
   */
  handleKeyDown(event) {
    const action = this.keyMappings[event.code];
    if (action) {
      event.preventDefault();
      this.gameManager.updateInput(action, true);
    }
  }
  
  /**
   * 处理按键释放事件
   */
  handleKeyUp(event) {
    const action = this.keyMappings[event.code];
    if (action) {
      event.preventDefault();
      this.gameManager.updateInput(action, false);
    }
  }
  
  /**
   * 获取当前输入状态
   */
  getInputState() {
    return this.gameManager.inputState;
  }
  
  /**
   * 添加自定义键位映射
   */
  addKeyMapping(keyCode, action) {
    this.keyMappings[keyCode] = action;
  }
  
  /**
   * 移除键位映射
   */
  removeKeyMapping(keyCode) {
    delete this.keyMappings[keyCode];
  }
  
  /**
   * 销毁输入管理器
   */
  destroy() {
    document.removeEventListener('keydown', this.handleKeyDown.bind(this));
    document.removeEventListener('keyup', this.handleKeyUp.bind(this));
  }
}
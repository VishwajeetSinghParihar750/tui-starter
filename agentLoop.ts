import { GoogleGenAI, Type } from "@google/genai";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { CohereClientV2 } from "cohere-ai";
import { exec } from "child_process";
import { promisify } from "util";
import readline from "readline";
import chalk from "chalk";

const execAsync = promisify(exec);

export interface AgentLoopOptions {
  historyFile?: string;
  initialMessages?: any[];
  title?: string;
  timestamp?: number;
}

const SYSTEM_INSTRUCTION = `
You are an autonomous coding assistant.

Your goal is to complete the user's request by using the available tools.

You have access to the following tools:

1. bash(command: string)
- Execute a command in the bash shell. Use this to find information, run tests, or execute actions.

2. shorten_context(context: string)
- Shorten or reset the context/conversation history when it starts to get big enough. This helps prevent context window overflow or high latency. The context/history will be cleared and replaced with the new context value you provide. This new context should contain a summary of the current state, original instructions, and any relevant details to keep.

Rules:
- Use bash whenever information or actions are needed.
- Explore the filesystem before making assumptions.
- Read files before modifying them.
- Prefer small, incremental changes.
- Verify your work by running commands and tests when possible.
- If a command fails, inspect the error and try to recover.
- Continue working until the task is complete.
- When finished, provide a concise summary of what was done.

Output either:
1. A tool call
or
2. A final response

Never invent command outputs. Only use information obtained from tool results.
`;

class SnakeGame {
  public width = 30;
  public height = 10;
  public snake: { x: number; y: number }[] = [];
  public dirX = 1;
  public dirY = 0;
  public foodX = 5;
  public foodY = 5;
  public score = 0;
  public gameOver = false;
  public mapIndex = 0;
  
  public maps = [
    // Map 0: Simple Border
    [
      "##############################",
      "#                            #",
      "#                            #",
      "#                            #",
      "#                            #",
      "#                            #",
      "#                            #",
      "#                            #",
      "#                            #",
      "##############################"
    ],
    // Map 1: Choke Points Cross
    [
      "##############################",
      "#                            #",
      "#         ##########         #",
      "#         ##########         #",
      "#                            #",
      "#                            #",
      "#         ##########         #",
      "#         ##########         #",
      "#                            #",
      "##############################"
    ],
    // Map 2: Inner Maze Pillars
    [
      "##############################",
      "#                            #",
      "#  #######          #######  #",
      "#  #    #            #    #  #",
      "#  #                         #",
      "#  #                         #",
      "#  #    #            #    #  #",
      "#  #######          #######  #",
      "#                            #",
      "##############################"
    ],
    // Map 3: The Spiral Cage
    [
      "##############################",
      "#  #                      #  #",
      "#  #  ##################  #  #",
      "#  #  #                #  #  #",
      "#     #   ##########   #     #",
      "#  #  #   #        #   #  #  #",
      "#  #  #                #  #  #",
      "#  #  ##################  #  #",
      "#  #                      #  #",
      "##############################"
    ]
  ];

  constructor() {
    this.mapIndex = Math.floor(Math.random() * this.maps.length);
    this.reset();
  }

  reset() {
    this.snake = [
      { x: 15, y: 5 },
      { x: 14, y: 5 },
      { x: 13, y: 5 }
    ];
    this.dirX = 1;
    this.dirY = 0;
    this.gameOver = false;
    this.spawnFood();
  }

  spawnFood() {
    const currentMap = this.maps[this.mapIndex];
    let attempts = 0;
    while (attempts < 500) {
      const rx = Math.floor(Math.random() * (this.width - 2)) + 1;
      const ry = Math.floor(Math.random() * (this.height - 2)) + 1;
      
      if (currentMap[ry] && currentMap[ry][rx] === " ") {
        const onSnake = this.snake.some(s => s.x === rx && s.y === ry);
        if (!onSnake) {
          this.foodX = rx;
          this.foodY = ry;
          return;
        }
      }
      attempts++;
    }
  }

  setDirection(dx: number, dy: number) {
    if (this.snake.length > 1) {
      const second = this.snake[1];
      const head = this.snake[0];
      if (head.x + dx === second.x && head.y + dy === second.y) {
        return;
      }
    }
    this.dirX = dx;
    this.dirY = dy;
  }

  tick() {
    if (this.gameOver) return;

    const head = this.snake[0];
    const nextX = head.x + this.dirX;
    const nextY = head.y + this.dirY;

    const currentMap = this.maps[this.mapIndex];
    if (nextY < 0 || nextY >= currentMap.length || nextX < 0 || nextX >= this.width) {
      this.gameOver = true;
      return;
    }

    if (currentMap[nextY][nextX] === "#") {
      this.gameOver = true;
      return;
    }

    const bitSelf = this.snake.some(s => s.x === nextX && s.y === nextY);
    if (bitSelf) {
      this.gameOver = true;
      return;
    }

    const nextHead = { x: nextX, y: nextY };
    this.snake.unshift(nextHead);

    if (nextX === this.foodX && nextY === this.foodY) {
      this.score += 10;
      this.spawnFood();
      if (this.score > 0 && this.score % 30 === 0) {
        this.mapIndex = (this.mapIndex + 1) % this.maps.length;
        this.spawnFood();
      }
    } else {
      this.snake.pop();
    }
  }

  render(): string[] {
    const currentMap = this.maps[this.mapIndex];
    const frame: string[][] = [];

    for (let r = 0; r < currentMap.length; r++) {
      const row: string[] = [];
      for (let c = 0; c < this.width; c++) {
        const char = currentMap[r][c];
        if (char === "#") {
          row.push(chalk.bgGray.gray("█"));
        } else {
          row.push(" ");
        }
      }
      frame.push(row);
    }

    if (this.foodY >= 0 && this.foodY < frame.length && this.foodX >= 0 && this.foodX < this.width) {
      frame[this.foodY][this.foodX] = chalk.bold.red("🍎");
    }

    this.snake.forEach((s, idx) => {
      if (s.y >= 0 && s.y < frame.length && s.x >= 0 && s.x < this.width) {
        if (idx === 0) {
          frame[s.y][s.x] = chalk.bold.green("O");
        } else {
          frame[s.y][s.x] = chalk.green("o");
        }
      }
    });

    return frame.map(row => row.join(""));
  }
}

class RaycasterGame {
  public width = 80;
  public height = 20;
  public posX = 3.5;
  public posY = 3.5;
  public dirX = 1.0;
  public dirY = 0.0;
  public planeX = 0.0;
  public planeY = 0.66;
  
  public map = [
    [1,1,1,1,1,1,1,1,1,1],
    [1,0,0,0,0,0,1,0,0,1],
    [1,0,1,1,0,0,1,0,0,1],
    [1,0,0,1,0,0,0,0,0,1],
    [1,0,0,1,0,0,0,1,0,1],
    [1,0,0,0,0,1,1,1,0,1],
    [1,0,1,0,0,0,0,0,0,1],
    [1,0,1,1,1,0,0,1,0,1],
    [1,0,0,0,0,0,0,1,0,1],
    [1,1,1,1,1,1,1,1,1,1],
  ];
  public mapSize = 10;
  
  public enemyX = 6.5;
  public enemyY = 6.5;
  public enemyHealth = 3;
  public score = 0;
  public isFiring = false;
  public flashTicks = 0;

  constructor() {
    this.width = process.stdout.columns || 80;
    this.height = Math.max(10, (process.stdout.rows || 24) - 5);
  }
  
  move(dir: number) {
    const moveSpeed = 0.25 * dir;
    const nextX = this.posX + this.dirX * moveSpeed;
    const nextY = this.posY + this.dirY * moveSpeed;
    if (this.map[Math.floor(this.posY)][Math.floor(nextX)] === 0) {
      this.posX = nextX;
    }
    if (this.map[Math.floor(nextY)][Math.floor(this.posX)] === 0) {
      this.posY = nextY;
    }
  }
  
  rotate(dir: number) {
    const rotSpeed = 0.15 * dir;
    const oldDirX = this.dirX;
    this.dirX = this.dirX * Math.cos(rotSpeed) - this.dirY * Math.sin(rotSpeed);
    this.dirY = oldDirX * Math.sin(rotSpeed) + this.dirY * Math.cos(rotSpeed);
    
    const oldPlaneX = this.planeX;
    this.planeX = this.planeX * Math.cos(rotSpeed) - this.planeY * Math.sin(rotSpeed);
    this.planeY = oldPlaneX * Math.sin(rotSpeed) + this.planeY * Math.cos(rotSpeed);
  }

  fire() {
    this.isFiring = true;
    this.flashTicks = 2;
    
    const dx = this.enemyX - this.posX;
    const dy = this.enemyY - this.posY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    
    const angleToEnemy = Math.atan2(dy, dx);
    const playerAngle = Math.atan2(this.dirY, this.dirX);
    
    let diff = Math.abs(angleToEnemy - playerAngle);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    
    if (diff < 0.25 && dist < 12) {
      this.enemyHealth--;
      if (this.enemyHealth <= 0) {
        this.score += 100;
        this.enemyHealth = 3;
        
        this.enemyX = Math.floor(Math.random() * 8) + 1.5;
        this.enemyY = Math.floor(Math.random() * 8) + 1.5;
        while (this.map[Math.floor(this.enemyY)][Math.floor(this.enemyX)] !== 0) {
          this.enemyX = Math.floor(Math.random() * 8) + 1.5;
          this.enemyY = Math.floor(Math.random() * 8) + 1.5;
        }
      } else {
        this.score += 20;
      }
    }
  }

  renderFrame(): string[] {
    const screen: string[][] = Array.from({ length: this.height }, () => Array(this.width).fill(" "));
    
    for (let x = 0; x < this.width; x++) {
      const cameraX = 2 * x / this.width - 1;
      const rayDirX = this.dirX + this.planeX * cameraX;
      const rayDirY = this.dirY + this.planeY * cameraX;
      
      let mapX = Math.floor(this.posX);
      let mapY = Math.floor(this.posY);
      
      const deltaDistX = Math.abs(1 / rayDirX);
      const deltaDistY = Math.abs(1 / rayDirY);
      let sideDistX, sideDistY;
      let stepX, stepY;
      let hit = 0;
      let side = 0;
      
      if (rayDirX < 0) {
        stepX = -1;
        sideDistX = (this.posX - mapX) * deltaDistX;
      } else {
        stepX = 1;
        sideDistX = (mapX + 1.0 - this.posX) * deltaDistX;
      }
      if (rayDirY < 0) {
        stepY = -1;
        sideDistY = (this.posY - mapY) * deltaDistY;
      } else {
        stepY = 1;
        sideDistY = (mapY + 1.0 - this.posY) * deltaDistY;
      }
      
      while (hit === 0) {
        if (sideDistX < sideDistY) {
          sideDistX += deltaDistX;
          mapX += stepX;
          side = 0;
        } else {
          sideDistY += deltaDistY;
          mapY += stepY;
          side = 1;
        }
        if (mapX < 0 || mapX >= this.mapSize || mapY < 0 || mapY >= this.mapSize) {
          hit = 1;
        } else if (this.map[mapY][mapX] > 0) {
          hit = 1;
        }
      }
      
      let perpWallDist;
      if (side === 0) perpWallDist = (mapX - this.posX + (1 - stepX) / 2) / rayDirX;
      else perpWallDist = (mapY - this.posY + (1 - stepY) / 2) / rayDirY;
      
      if (perpWallDist < 0.1) perpWallDist = 0.1;
      const lineHeight = Math.floor(this.height / perpWallDist);
      const drawStart = Math.max(0, Math.floor(-lineHeight / 2 + this.height / 2));
      const drawEnd = Math.min(this.height - 1, Math.floor(lineHeight / 2 + this.height / 2));
      
      let char = "█";
      if (perpWallDist > 8) char = ".";
      else if (perpWallDist > 5) char = "░";
      else if (perpWallDist > 3) char = "▒";
      else if (perpWallDist > 1.5) char = "▓";
      
      const colorChar = side === 1 ? chalk.blue(char) : chalk.cyan(char);
      
      for (let y = 0; y < this.height; y++) {
        if (y >= drawStart && y <= drawEnd) {
          screen[y][x] = colorChar;
        } else if (y < drawStart) {
          if ((x * 7 + y * 3) % 47 === 0) {
            screen[y][x] = chalk.dim(".");
          } else {
            screen[y][x] = " ";
          }
        } else {
          screen[y][x] = chalk.gray(".");
        }
      }
    }
    
    // Draw Enemy / Monster
    const dx = this.enemyX - this.posX;
    const dy = this.enemyY - this.posY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    
    const spriteAngle = Math.atan2(dy, dx) - Math.atan2(this.dirY, this.dirX);
    let normAngle = spriteAngle;
    while (normAngle < -Math.PI) normAngle += 2 * Math.PI;
    while (normAngle > Math.PI) normAngle -= 2 * Math.PI;
    
    if (Math.abs(normAngle) < 0.6) {
      const screenX = Math.floor((this.width / 2) * (1 + normAngle / 0.6));
      const spriteHeight = Math.floor(this.height / dist);
      
      if (spriteHeight > 1 && dist > 0.5) {
        const spriteStart = Math.max(0, Math.floor(-spriteHeight / 2 + this.height / 2));
        const spriteEnd = Math.min(this.height - 1, Math.floor(spriteHeight / 2 + this.height / 2));
        
        const spriteRows = spriteEnd - spriteStart;
        for (let y = spriteStart; y <= spriteEnd; y++) {
          const sy = (y - spriteStart) / spriteRows;
          const sxStart = Math.max(0, screenX - Math.floor(spriteHeight / 4));
          const sxEnd = Math.min(this.width - 1, screenX + Math.floor(spriteHeight / 4));
          for (let sx = sxStart; sx <= sxEnd; sx++) {
            if (sy < 0.3) {
              screen[y][sx] = chalk.red("^");
            } else if (sy < 0.6) {
              screen[y][sx] = chalk.bold.red("O");
            } else {
              screen[y][sx] = chalk.red("V");
            }
          }
        }
      }
    }
    
    const hudY = this.height - 4;
    const midX = Math.floor(this.width / 2);
    
    if (screen[Math.floor(this.height / 2)][midX] === " " || screen[Math.floor(this.height / 2)][midX] === chalk.gray(".")) {
      screen[Math.floor(this.height / 2)][midX] = chalk.bold.green("+");
    }
    
    if (this.isFiring && this.flashTicks > 0) {
      this.flashTicks--;
      const flashStr = chalk.bgYellow.red("  * BANG! *  ");
      for (let offset = -6; offset <= 6; offset++) {
        screen[Math.floor(this.height / 2) - 2][midX + offset] = flashStr[offset + 6];
      }
    } else {
      this.isFiring = false;
    }
    
    const gunOffset = this.isFiring ? -1 : 0;
    const gunLines = [
      "      [|   |]      ",
      "      [|===|]      ",
      "     /=======\\     ",
      "    /========= \\   "
    ];
    
    gunLines.forEach((line, idx) => {
      const targetY = hudY + idx + gunOffset;
      if (targetY >= 0 && targetY < this.height) {
        const startX = midX - Math.floor(line.length / 2);
        for (let i = 0; i < line.length; i++) {
          if (line[i] !== " ") {
            screen[targetY][startX + i] = chalk.bold.white(line[i]);
          }
        }
      }
    });

    return screen.map(row => row.join(""));
  }
}

class BouncingWidget {
  private width = 25;
  private height = 5;
  private x = 2;
  private y = 1;
  private dx = 1;
  private dy = 1;

  tick(): string[] {
    this.x += this.dx;
    this.y += this.dy;

    if (this.x <= 0 || this.x >= this.width - 1) this.dx *= -1;
    if (this.y <= 0 || this.y >= this.height - 1) this.dy *= -1;

    this.x = Math.max(0, Math.min(this.width - 1, this.x));
    this.y = Math.max(0, Math.min(this.height - 1, this.y));

    const lines: string[] = [];
    lines.push(chalk.cyan("┌" + "─".repeat(this.width) + "┐"));
    for (let r = 0; r < this.height; r++) {
      let rowStr = "";
      for (let c = 0; c < this.width; c++) {
        if (r === this.y && c === this.x) {
          rowStr += chalk.bold.magenta("●");
        } else {
          rowStr += " ";
        }
      }
      lines.push(chalk.cyan("│") + rowStr + chalk.cyan("│"));
    }
    lines.push(chalk.cyan("└" + "─".repeat(this.width) + "┘"));
    return lines;
  }
}

class Spinner {
  private timer: any = null;
  private gameTimer: any = null;
  private frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  private index = 0;
  private widget = new BouncingWidget();
  private lastLineCount = 0;
  private isGaming = false;
  private game: RaycasterGame | null = null;

  constructor(private text: string) {}

  start() {
    this.index = 0;
    this.lastLineCount = 0;
    this.isGaming = false;
    process.stdout.write("\x1B[?25l");

    const handleLaunchKey = (str: string, key: any) => {
      if (!key) return;
      if (key.name === "g" && !this.isGaming) {
        process.stdin.removeListener("keypress", handleLaunchKey);
        this.startGame();
      } else if (key.name === "s" && !this.isGaming) {
        process.stdin.removeListener("keypress", handleLaunchKey);
        this.startSnakeGame();
      }
    };

    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
    }
    process.stdin.resume();
    readline.emitKeypressEvents(process.stdin);
    process.stdin.on("keypress", handleLaunchKey);
    (this as any)._launchKeyHandler = handleLaunchKey;

    this.startSpinnerTimer();
  }

  private startSpinnerTimer() {
    this.timer = setInterval(() => {
      if (this.lastLineCount > 0) {
        process.stdout.write(`\r\x1B[K\x1B[1A`.repeat(this.lastLineCount) + `\r\x1B[K`);
      }

      const frame = this.frames[this.index];
      const header = `${chalk.cyan(frame)} ${chalk.yellow(this.text)}  ${chalk.bold.green("[Press G: 3D FPS Game | S: Snake Maze Game while waiting!]")}`;
      const widgetLines = this.widget.tick();

      console.log(header);
      widgetLines.forEach(l => console.log(l));

      this.lastLineCount = 1 + widgetLines.length;
      this.index = (this.index + 1) % this.frames.length;
    }, 100);
  }

  private startGame() {
    this.isGaming = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    console.clear();

    this.game = new RaycasterGame();

    this.gameTimer = setInterval(() => {
      if (!this.game) return;
      const frames = this.game.renderFrame();
      console.clear();
      frames.forEach(f => console.log(f));
      console.log(chalk.bold.yellow(` SCORE: ${this.game.score} | ENEMY HEALTH: ${"█".repeat(this.game.enemyHealth)}`));
      console.log(chalk.bold.green(` Controls: [W/S] Move | [A/D] Turn | [Space/F] Shoot | [Q] Quit Game to Spinner`));
    }, 66);

    const handleGameKey = (str: string, key: any) => {
      if (!key || !this.isGaming || !this.game) return;
      if (key.name === "q") {
        this.stopGame();
      } else if (key.name === "w" || key.name === "up") {
        this.game.move(1);
      } else if (key.name === "s" || key.name === "down") {
        this.game.move(-1);
      } else if (key.name === "a" || key.name === "left") {
        this.game.rotate(-1);
      } else if (key.name === "d" || key.name === "right") {
        this.game.rotate(1);
      } else if (key.name === "space" || key.name === "f") {
        this.game.fire();
      }
    };

    process.stdin.on("keypress", handleGameKey);
    (this as any)._gameKeyHandler = handleGameKey;
  }

  private startSnakeGame() {
    this.isGaming = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    console.clear();

    const snakeGame = new SnakeGame();
    this.gameTimer = setInterval(() => {
      snakeGame.tick();
      console.clear();
      console.log(chalk.bold.yellow(`┌${"─".repeat(30)}┐`));
      console.log(chalk.bold.yellow(`│       SNAKE MAZE CHALLENGE   │`));
      console.log(chalk.bold.yellow(`└${"─".repeat(30)}┘`));
      
      const frameLines = snakeGame.render();
      frameLines.forEach(l => console.log(l));
      
      console.log(chalk.bold.yellow(`\n SCORE: ${snakeGame.score} | MAP COMPLEXITY: ${snakeGame.mapIndex + 1}/4`));
      if (snakeGame.gameOver) {
        console.log(chalk.bold.red(` GAME OVER! Press [R] to Restart | [Q] to Quit to Spinner`));
      } else {
        console.log(chalk.bold.green(` Controls: [W/A/S/D] or [Arrow Keys] Steer | [Q] Quit`));
      }
    }, 120);

    const handleSnakeKey = (str: string, key: any) => {
      if (!key || !this.isGaming) return;
      if (key.name === "q") {
        this.stopSnakeGame();
      } else if (key.name === "r" && snakeGame.gameOver) {
        snakeGame.reset();
      } else if (key.name === "w" || key.name === "up") {
        snakeGame.setDirection(0, -1);
      } else if (key.name === "s" || key.name === "down") {
        snakeGame.setDirection(0, 1);
      } else if (key.name === "a" || key.name === "left") {
        snakeGame.setDirection(-1, 0);
      } else if (key.name === "d" || key.name === "right") {
        snakeGame.setDirection(1, 0);
      }
    };

    process.stdin.on("keypress", handleSnakeKey);
    (this as any)._snakeKeyHandler = handleSnakeKey;
  }

  private stopGame() {
    this.isGaming = false;
    if (this.gameTimer) {
      clearInterval(this.gameTimer);
      this.gameTimer = null;
    }
    const handler = (this as any)._gameKeyHandler;
    if (handler) {
      process.stdin.removeListener("keypress", handler);
    }
    console.clear();
    this.lastLineCount = 0;
    this.startSpinnerTimer();

    const handleLaunchKey = (this as any)._launchKeyHandler;
    if (handleLaunchKey) {
      process.stdin.on("keypress", handleLaunchKey);
    }
  }

  private stopSnakeGame() {
    this.isGaming = false;
    if (this.gameTimer) {
      clearInterval(this.gameTimer);
      this.gameTimer = null;
    }
    const handler = (this as any)._snakeKeyHandler;
    if (handler) {
      process.stdin.removeListener("keypress", handler);
    }
    console.clear();
    this.lastLineCount = 0;
    this.startSpinnerTimer();

    const handleLaunchKey = (this as any)._launchKeyHandler;
    if (handleLaunchKey) {
      process.stdin.on("keypress", handleLaunchKey);
    }
  }

  stop(success = true) {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.gameTimer) {
      clearInterval(this.gameTimer);
      this.gameTimer = null;
    }
    this.isGaming = false;
    
    const launchHandler = (this as any)._launchKeyHandler;
    if (launchHandler) {
      process.stdin.removeListener("keypress", launchHandler);
    }
    const gameHandler = (this as any)._gameKeyHandler;
    if (gameHandler) {
      process.stdin.removeListener("keypress", gameHandler);
    }
    const snakeHandler = (this as any)._snakeKeyHandler;
    if (snakeHandler) {
      process.stdin.removeListener("keypress", snakeHandler);
    }
    
    process.stdout.write("\x1B[?25h");
    console.clear();

    if (success) {
      console.log(`${chalk.green("✔")} ${chalk.bold(this.text)} Finished.`);
    } else {
      console.log(`${chalk.red("✖")} ${chalk.bold(this.text)} Failed.`);
    }
  }
}

const bash = async (cmd: string) => {
  const spinner = new Spinner(`Executing: ${cmd}`);
  spinner.start();
  try {
    const { stderr, stdout } = await execAsync(cmd);
    spinner.stop(true);
    return { success: true, stderr, stdout };
  } catch (error: any) {
    spinner.stop(false);
    return {
      success: false,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? error.message,
    };
  }
};

const askUser = (query: string = "\n> "): Promise<string> => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(query, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
};

const saveHistory = async (historyFile: string, data: any) => {
  try {
    await Bun.write(historyFile, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error("Error saving conversation history:", e);
  }
};

const bashFunction = {
  name: "bash",
  description: `bash --version
GNU bash, version 5.2.21(1)-release (x86_64-pc-linux-gnu)
Copyright (C) 2022 Free Software Foundation, Inc.
License GPLv3+: GNU bash, version 5.2.21(1)-release (x86_64-pc-linux-gnu)

This is free software; you are free to change and redistribute it.
There is NO WARRANTY, to the extent permitted by law.`,
  parameters: {
    type: Type.OBJECT,
    properties: {
      command: {
        type: Type.STRING,
        description: "the command to run on bash terminal ex. ls",
      },
    },
    required: ["command"],
  },
};

const shortenContextFunction = {
  name: "shorten_context",
  description: "Shorten or reset the context/conversation history when it starts to get big enough. This helps prevent context window overflow or high latency. The context/history will be cleared and replaced with this new context.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      context: {
        type: Type.STRING,
        description: "The shortened/summarized context or conversation history to keep.",
      },
    },
    required: ["context"],
  },
};

const openAiTools = [
  {
    type: "function" as const,
    function: {
      name: "bash",
      description: `bash --version
GNU bash, version 5.2.21(1)-release (x86_64-pc-linux-gnu)
Copyright (C) 2022 Free Software Foundation, Inc.
License GPLv3+: GNU bash, version 5.2.21(1)-release (x86_64-pc-linux-gnu)

This is free software; you are free to change and redistribute it.
There is NO WARRANTY, to the extent permitted by law.`,
      parameters: {
        type: "object",
        properties: {
          command: {
            type: "string",
            description: "the command to run on bash terminal ex. ls",
          },
        },
        required: ["command"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "shorten_context",
      description: "Shorten or reset the context/conversation history when it starts to get big enough. This helps prevent context window overflow or high latency. The context/history will be cleared and replaced with this new context.",
      parameters: {
        type: "object",
        properties: {
          context: {
            type: "string",
            description: "The shortened/summarized context or conversation history to keep.",
          },
        },
        required: ["context"],
      },
    },
  }
];

const cohereTools = [
  {
    type: "function" as const,
    function: {
      name: "bash",
      description: `Execute a command in the bash shell. Use this to find information, run tests, or execute actions.`,
      parameters: {
        type: "object",
        properties: {
          command: {
            type: "string",
            description: "the command to run on bash terminal ex. ls",
          },
        },
        required: ["command"],
      }
    }
  },
  {
    type: "function" as const,
    function: {
      name: "shorten_context",
      description: "Shorten or reset the context/conversation history when it starts to get big enough. This helps prevent context window overflow or high latency. The context/history will be cleared and replaced with this new context.",
      parameters: {
        type: "object",
        properties: {
          context: {
            type: "string",
            description: "The shortened/summarized context or conversation history to keep.",
          },
        },
        required: ["context"],
      }
    }
  }
];

const claudeTools = [
  {
    name: "bash",
    description: `bash --version
GNU bash, version 5.2.21(1)-release (x86_64-pc-linux-gnu)
Copyright (C) 2022 Free Software Foundation, Inc.
License GPLv3+: GNU bash, version 5.2.21(1)-release (x86_64-pc-linux-gnu)

This is free software; you are free to change and redistribute it.
There is NO WARRANTY, to the extent permitted by law.`,
    input_schema: {
      type: "object" as const,
      properties: {
        command: {
          type: "string",
          description: "the command to run on bash terminal ex. ls",
        },
      },
      required: ["command"],
    },
  },
  {
    name: "shorten_context",
    description: "Shorten or reset the context/conversation history when it starts to get big enough. This helps prevent context window overflow or high latency. The context/history will be cleared and replaced with this new context.",
    input_schema: {
      type: "object" as const,
      properties: {
        context: {
          type: "string",
          description: "The shortened/summarized context or conversation history to keep.",
        },
      },
      required: ["context"],
    },
  }
];

const getResponseFromAi = async (contents: any[], defaultModel: string, apiKey: string) => {
  const ai = new GoogleGenAI({ apiKey });
  const spinner = new Spinner(`AI (${defaultModel}) is thinking...`);
  spinner.start();
  try {
    const res = await ai.models.generateContent({
      model: defaultModel,
      contents,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        tools: [{ functionDeclarations: [bashFunction, shortenContextFunction] }],
      },
    });
    spinner.stop(true);
    return res;
  } catch (e: any) {
    spinner.stop(false);
    throw e;
  }
};

const runOpenAiCompatible = async (
  message: string,
  model: string,
  apiKey: string,
  baseURL?: string,
  options?: AgentLoopOptions
) => {
  const openAiOptions: any = { apiKey };
  if (baseURL) {
    openAiOptions.baseURL = baseURL;
  }
  const openai = new OpenAI(openAiOptions);

  let messages: any[] = [];
  let isResumed = false;

  if (options?.initialMessages && options.initialMessages.length > 0) {
    messages = [...options.initialMessages];
    isResumed = true;
  } else {
    let currentInput = message;
    if (!currentInput || currentInput.trim() === "") {
      currentInput = await askUser();
    }
    if (currentInput.toLowerCase().trim() === "exit" || currentInput.toLowerCase().trim() === "quit") {
      console.log("Exiting chat session...");
      return;
    }
    messages = [
      { role: "system", content: SYSTEM_INSTRUCTION },
      { role: "user", content: currentInput },
    ];
  }

  const saveState = async () => {
    if (options?.historyFile) {
      const firstUserMsg = messages.find(m => m.role === "user");
      const title = options.title || (firstUserMsg && typeof firstUserMsg.content === "string" ? firstUserMsg.content.substring(0, 50) : "OpenAI Conversation");
      await saveHistory(options.historyFile, {
        model,
        type: "openai",
        messages,
        title,
        timestamp: options.timestamp || Date.now(),
      });
    }
  };

  if (!isResumed) {
    await saveState();
  }

  let actualModel = model;
  if (model === "chatgpt4.0") actualModel = "gpt-4o";
  else if (model === "chatgpt5.0") actualModel = "gpt-4o";

  while (true) {
    if (isResumed && messages[messages.length - 1]?.role === "assistant") {
      isResumed = false;
      const nextInput = await askUser();
      if (nextInput.toLowerCase().trim() === "exit" || nextInput.toLowerCase().trim() === "quit") {
        console.log("Exiting chat session...");
        break;
      }
      messages.push({
        role: "user",
        content: nextInput,
      });
      await saveState();
    }

    const spinner = new Spinner(`AI (${actualModel}) is thinking...`);
    spinner.start();
    let response;
    try {
      response = await openai.chat.completions.create({
        model: actualModel,
        messages: messages,
        tools: openAiTools,
      });
      spinner.stop(true);
    } catch (e: any) {
      spinner.stop(false);
      throw e;
    }

    while (response.choices[0]?.finish_reason === "tool_calls") {
      const choice = response.choices[0];
      messages.push(choice.message);

      const toolCalls = choice.message.tool_calls;
      let shouldReset = false;
      let newContextValue = "";

      if (toolCalls && toolCalls.length > 0) {
        for (const toolCall of toolCalls) {
          const tf = toolCall as any;
          if (tf.function.name === "bash") {
            const args = JSON.parse(tf.function.arguments);
            const cmd = args.command;
            const result = await bash(cmd);
            messages.push({
              role: "tool",
              tool_call_id: tf.id,
              content: JSON.stringify(result),
            });
          } else if (tf.function.name === "shorten_context") {
            shouldReset = true;
            try {
              const args = JSON.parse(tf.function.arguments || "{}");
              newContextValue = args.context || "";
            } catch (e) {
              newContextValue = tf.function.arguments || "";
            }
          }
        }
      } else {
        break;
      }

      if (shouldReset) {
        messages = [
          { role: "system", content: SYSTEM_INSTRUCTION },
          { role: "user", content: newContextValue },
        ];
      }
      await saveState();

      spinner.start();
      try {
        response = await openai.chat.completions.create({
          model: actualModel,
          messages: messages,
          tools: openAiTools,
        });
        spinner.stop(true);
      } catch (e: any) {
        spinner.stop(false);
        throw e;
      }
    }

    const finalChoiceMessage = response.choices[0]?.message;
    const finalText = finalChoiceMessage?.content || "";
    console.log(finalText);

    if (finalChoiceMessage) {
      messages.push(finalChoiceMessage);
    }
    await saveState();

    const nextInput = await askUser();
    if (nextInput.toLowerCase().trim() === "exit" || nextInput.toLowerCase().trim() === "quit") {
      console.log("Exiting chat session...");
      break;
    }
    messages.push({
      role: "user",
      content: nextInput,
    });
    await saveState();
  }
};

const runCohere = async (
  message: string,
  model: string,
  apiKey: string,
  options?: AgentLoopOptions
) => {
  const cohere = new CohereClientV2({ token: apiKey });

  let messages: any[] = [];
  let isResumed = false;

  if (options?.initialMessages && options.initialMessages.length > 0) {
    messages = [...options.initialMessages];
    isResumed = true;
  } else {
    let currentInput = message;
    if (!currentInput || currentInput.trim() === "") {
      currentInput = await askUser();
    }
    if (currentInput.toLowerCase().trim() === "exit" || currentInput.toLowerCase().trim() === "quit") {
      console.log("Exiting chat session...");
      return;
    }
    messages = [{ role: "user", content: currentInput }];
  }

  const saveState = async () => {
    if (options?.historyFile) {
      const firstUserMsg = messages.find(m => m.role === "user");
      const title = options.title || (firstUserMsg && typeof firstUserMsg.content === "string" ? firstUserMsg.content.substring(0, 50) : "Cohere Conversation");
      await saveHistory(options.historyFile, {
        model,
        type: "cohere",
        messages,
        title,
        timestamp: options.timestamp || Date.now(),
      });
    }
  };

  if (!isResumed) {
    await saveState();
  }

  while (true) {
    if (isResumed && messages[messages.length - 1]?.role === "assistant") {
      isResumed = false;
      const nextInput = await askUser();
      if (nextInput.toLowerCase().trim() === "exit" || nextInput.toLowerCase().trim() === "quit") {
        console.log("Exiting chat session...");
        break;
      }
      messages.push({
        role: "user",
        content: nextInput,
      });
      await saveState();
    }

    const spinner = new Spinner(`AI (${model}) is thinking...`);
    spinner.start();
    let response;
    try {
      response = await cohere.chat({
        model: model,
        messages: messages,
        tools: cohereTools,
      });
      spinner.stop(true);
    } catch (e: any) {
      spinner.stop(false);
      throw e;
    }

    while (response.finishReason && response.finishReason.toUpperCase() === "TOOL_CALL") {
      const assistantMsg = response.message;
      const toolCalls = assistantMsg?.toolCalls;
      let shouldReset = false;
      let newContextValue = "";

      if (toolCalls && toolCalls.length > 0) {
        const tempMessages = [...messages];
        tempMessages.push({
          role: "assistant",
          content: assistantMsg?.content,
          toolCalls: assistantMsg?.toolCalls,
          toolPlan: assistantMsg?.toolPlan,
        });

        for (const toolCall of toolCalls) {
          if (toolCall.function && toolCall.function.name === "bash") {
            const args = JSON.parse(toolCall.function.arguments || "{}");
            const cmd = args.command;
            const result = await bash(cmd);
            tempMessages.push({
              role: "tool",
              toolCallId: toolCall.id,
              content: [
                {
                  type: "text",
                  text: JSON.stringify(result),
                }
              ],
            });
          } else if (toolCall.function && toolCall.function.name === "shorten_context") {
            shouldReset = true;
            try {
              const args = JSON.parse(toolCall.function.arguments || "{}");
              newContextValue = args.context || "";
            } catch (e) {
              newContextValue = toolCall.function.arguments || "";
            }
          }
        }

        if (shouldReset) {
          messages = [{ role: "user", content: newContextValue }];
        } else {
          messages = tempMessages;
        }
      } else {
        break;
      }
      await saveState();

      spinner.start();
      try {
        response = await cohere.chat({
          model: model,
          messages: messages,
          tools: cohereTools,
        });
        spinner.stop(true);
      } catch (e: any) {
        spinner.stop(false);
        throw e;
      }
    }

    const content = response.message?.content;
    if (typeof content === "string") {
      console.log(content);
    } else if (Array.isArray(content)) {
      const textBlocks = content.filter((block: any) => block.type === "text" || !block.type);
      const finalText = textBlocks.map((block: any) => block.text || block.text?.text || "").join("\n");
      console.log(finalText);
    }

    if (response.message) {
      messages.push({
        role: "assistant",
        content: response.message.content,
      });
    }
    await saveState();

    const nextInput = await askUser();
    if (nextInput.toLowerCase().trim() === "exit" || nextInput.toLowerCase().trim() === "quit") {
      console.log("Exiting chat session...");
      break;
    }
    messages.push({
      role: "user",
      content: nextInput,
    });
    await saveState();
  }
};

const agentLoop = async (message: string, options?: AgentLoopOptions) => {
  let defaultModelFile = Bun.file("~/.local/state/opencode/defaultAgent.json");
  let defaultModel = "gemini-3.5-flash";
  try {
    defaultModel = await defaultModelFile.json();
  } catch (e) {
    // file might not exist or be invalid, fallback to gemini-3.5-flash
  }
  if (!defaultModel) defaultModel = "gemini-3.5-flash";

  let apiKeysFile = Bun.file("~/.local/state/opencode/apiKeys.json");
  let apiKeys: any = {};
  try {
    apiKeys = await apiKeysFile.json();
  } catch (e) {
    // fallback to empty keys
  }

  let apiKey = apiKeys[defaultModel];
  if (!apiKey) {
    if (defaultModel.toLowerCase().includes("claude")) {
      apiKey = apiKeys["claude"] || process.env.ANTHROPIC_API_KEY || "";
    } else if (defaultModel.toLowerCase().includes("gemini")) {
      apiKey = apiKeys["gemini"] || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
    } else if (
      defaultModel.toLowerCase().includes("gpt") ||
      defaultModel.toLowerCase().includes("openai") ||
      defaultModel.toLowerCase().includes("o1") ||
      defaultModel.toLowerCase().includes("o3") ||
      defaultModel.toLowerCase().includes("chatgpt")
    ) {
      apiKey = apiKeys["openai"] || process.env.OPENAI_API_KEY || "";
    } else if (defaultModel.toLowerCase().includes("cohere") || defaultModel.toLowerCase().includes("command")) {
      apiKey = apiKeys["cohere"] || process.env.COHERE_API_KEY || "";
    } else if (defaultModel.toLowerCase().includes("mistral") || defaultModel.toLowerCase().includes("codestral")) {
      apiKey = apiKeys["mistral"] || process.env.MISTRAL_API_KEY || "";
    } else if (
      defaultModel.toLowerCase().includes("groq") ||
      defaultModel.toLowerCase().includes("llama3") ||
      defaultModel.toLowerCase().includes("mixtral-8x")
    ) {
      apiKey = apiKeys["groq"] || process.env.GROQ_API_KEY || "";
    } else if (defaultModel.toLowerCase().includes("deepseek")) {
      apiKey = apiKeys["deepseek"] || process.env.DEEPSEEK_API_KEY || "";
    } else if (defaultModel.toLowerCase().includes("openrouter")) {
      apiKey = apiKeys["openrouter"] || process.env.OPENROUTER_API_KEY || "";
    }
  }

  if (!apiKey) apiKey = "";

  if (defaultModel.toLowerCase().includes("claude")) {
    const anthropic = new Anthropic({ apiKey });
    let messages: any[] = [];
    let isResumed = false;

    if (options?.initialMessages && options.initialMessages.length > 0) {
      messages = [...options.initialMessages];
      isResumed = true;
    } else {
      let currentInput = message;
      if (!currentInput || currentInput.trim() === "") {
        currentInput = await askUser();
      }
      if (currentInput.toLowerCase().trim() === "exit" || currentInput.toLowerCase().trim() === "quit") {
        console.log("Exiting chat session...");
        return;
      }
      messages = [{ role: "user", content: currentInput }];
    }

    const saveState = async () => {
      if (options?.historyFile) {
        const firstUserMsg = messages.find(m => m.role === "user");
        let firstPrompt = "";
        if (firstUserMsg) {
          if (typeof firstUserMsg.content === "string") {
            firstPrompt = firstUserMsg.content;
          } else if (Array.isArray(firstUserMsg.content)) {
            firstPrompt = firstUserMsg.content.map((b: any) => b.text || "").join(" ");
          }
        }
        const title = options.title || firstPrompt.substring(0, 50) || "Claude Conversation";
        await saveHistory(options.historyFile, {
          model: defaultModel,
          type: "claude",
          messages,
          title,
          timestamp: options.timestamp || Date.now(),
        });
      }
    };

    if (!isResumed) {
      await saveState();
    }

    while (true) {
      if (isResumed && messages[messages.length - 1]?.role === "assistant") {
        isResumed = false;
        const nextInput = await askUser();
        if (nextInput.toLowerCase().trim() === "exit" || nextInput.toLowerCase().trim() === "quit") {
          console.log("Exiting chat session...");
          break;
        }
        messages.push({
          role: "user",
          content: nextInput,
        });
        await saveState();
      }

      const spinner = new Spinner(`AI (${defaultModel}) is thinking...`);
      spinner.start();
      let response;
      try {
        response = await anthropic.messages.create({
          model: defaultModel,
          max_tokens: 4000,
          system: SYSTEM_INSTRUCTION,
          messages: messages,
          tools: claudeTools,
        });
        spinner.stop(true);
      } catch (e: any) {
        spinner.stop(false);
        throw e;
      }

      while (response.stop_reason === "tool_use") {
        const toolResults: any[] = [];
        let shouldReset = false;
        let newContextValue = "";

        for (const block of response.content) {
          if (block.type === "tool_use") {
            const { name, input, id } = block;
            if (name === "bash") {
              const cmd = (input as any).command;
              const result = await bash(cmd);
              toolResults.push({
                type: "tool_result",
                tool_use_id: id,
                content: JSON.stringify(result),
              });
            } else if (name === "shorten_context") {
              shouldReset = true;
              newContextValue = (input as any).context || "";
            }
          }
        }

        if (shouldReset) {
          messages = [{ role: "user", content: newContextValue }];
        } else {
          messages.push({
            role: "assistant",
            content: response.content,
          });
          messages.push({
            role: "user",
            content: toolResults,
          });
        }
        await saveState();

        spinner.start();
        try {
          response = await anthropic.messages.create({
            model: defaultModel,
            max_tokens: 4000,
            system: SYSTEM_INSTRUCTION,
            messages: messages,
            tools: claudeTools,
          });
          spinner.stop(true);
        } catch (e: any) {
          spinner.stop(false);
          throw e;
        }
      }

      const textBlocks = response.content.filter((block: any) => block.type === "text");
      const finalText = textBlocks.map((block: any) => block.text).join("\n");
      console.log(finalText);

      // Save assistant response to conversation history
      messages.push({
        role: "assistant",
        content: response.content,
      });
      await saveState();

      // Get next user prompt
      const nextInput = await askUser();
      if (nextInput.toLowerCase().trim() === "exit" || nextInput.toLowerCase().trim() === "quit") {
        console.log("Exiting chat session...");
        break;
      }
      messages.push({
        role: "user",
        content: nextInput,
      });
      await saveState();
    }

  } else if (
    defaultModel.toLowerCase().includes("gpt") ||
    defaultModel.toLowerCase().includes("openai") ||
    defaultModel.toLowerCase().includes("o1") ||
    defaultModel.toLowerCase().includes("o3") ||
    defaultModel.toLowerCase().includes("chatgpt") ||
    defaultModel.toLowerCase().includes("groq") ||
    defaultModel.toLowerCase().includes("llama3") ||
    defaultModel.toLowerCase().includes("mixtral-8x") ||
    defaultModel.toLowerCase().includes("mistral") ||
    defaultModel.toLowerCase().includes("codestral") ||
    defaultModel.toLowerCase().includes("deepseek") ||
    defaultModel.toLowerCase().includes("openrouter") ||
    defaultModel.toLowerCase().includes("ollama")
  ) {
    // OpenAI and OpenAI-compatible flow
    let baseURL: string | undefined = undefined;
    if (
      defaultModel.toLowerCase().includes("groq") ||
      defaultModel.toLowerCase().includes("llama3") ||
      defaultModel.toLowerCase().includes("mixtral-8x")
    ) {
      baseURL = "https://api.groq.com/openai/v1";
    } else if (defaultModel.toLowerCase().includes("mistral") || defaultModel.toLowerCase().includes("codestral")) {
      baseURL = "https://api.mistral.ai/v1";
    } else if (defaultModel.toLowerCase().includes("deepseek")) {
      baseURL = "https://api.deepseek.com/v1";
    } else if (defaultModel.toLowerCase().includes("openrouter")) {
      baseURL = "https://openrouter.ai/api/v1";
    } else if (defaultModel.toLowerCase().includes("ollama")) {
      baseURL = "http://localhost:11434/v1";
    }

    await runOpenAiCompatible(message, defaultModel, apiKey, baseURL, options);

  } else if (defaultModel.toLowerCase().includes("cohere") || defaultModel.toLowerCase().includes("command")) {
    // Cohere flow
    await runCohere(message, defaultModel, apiKey, options);

  } else {
    // Gemini/Fallback flow
    let contents: any[] = [];
    let isResumed = false;

    if (options?.initialMessages && options.initialMessages.length > 0) {
      contents = [...options.initialMessages];
      isResumed = true;
    } else {
      let currentInput = message;
      if (!currentInput || currentInput.trim() === "") {
        currentInput = await askUser();
      }
      if (currentInput.toLowerCase().trim() === "exit" || currentInput.toLowerCase().trim() === "quit") {
        console.log("Exiting chat session...");
        return;
      }
      contents = [{ role: "user", parts: [{ text: currentInput }] }];
    }

    const saveState = async () => {
      if (options?.historyFile) {
        const firstUserMsg = contents.find(m => m.role === "user");
        let firstPrompt = "";
        if (firstUserMsg && firstUserMsg.parts && firstUserMsg.parts[0]) {
          firstPrompt = firstUserMsg.parts[0].text || "";
        }
        const title = options.title || firstPrompt.substring(0, 50) || "Gemini Conversation";
        await saveHistory(options.historyFile, {
          model: defaultModel,
          type: "gemini",
          messages: contents,
          title,
          timestamp: options.timestamp || Date.now(),
        });
      }
    };

    if (!isResumed) {
      await saveState();
    }

    while (true) {
      if (isResumed && contents[contents.length - 1]?.role === "model") {
        isResumed = false;
        const nextInput = await askUser();
        if (nextInput.toLowerCase().trim() === "exit" || nextInput.toLowerCase().trim() === "quit") {
          console.log("Exiting chat session...");
          break;
        }
        contents.push({
          role: "user",
          parts: [{ text: nextInput }],
        });
        await saveState();
      }

      let response: any = await getResponseFromAi(contents, defaultModel, apiKey);
      if (!response) return;

      while (response.functionCalls && response.functionCalls.length > 0) {
        const fc = response.functionCalls;
        let shouldReset = false;
        let newContextValue = "";
        const tempContents = [...contents];
        tempContents.push(response.candidates![0]?.content);

        for (let f of fc) {
          if (f.name == "shorten_context") {
            shouldReset = true;
            newContextValue = (f.args as any).context as string;
          } else if (f.name == "bash") {
            let curFunctionResponse = await bash(f!.args!.command as string);

            tempContents.push({
              role: "user",
              parts: [
                {
                  functionResponse: {
                    name: f.name,
                    response: curFunctionResponse,
                    id: f.id,
                  },
                },
              ],
            });
          }
        }

        if (shouldReset) {
          contents = [{ role: "user", parts: [{ text: newContextValue }] }];
        } else {
          contents = tempContents;
        }
        await saveState();
        
        response = await getResponseFromAi(contents, defaultModel, apiKey);
      }

      console.log(response.text);

      if (response.candidates && response.candidates[0]?.content) {
        contents.push(response.candidates[0].content);
      }
      await saveState();

      const nextInput = await askUser();
      if (nextInput.toLowerCase().trim() === "exit" || nextInput.toLowerCase().trim() === "quit") {
        console.log("Exiting chat session...");
        break;
      }
      contents.push({
        role: "user",
        parts: [{ text: nextInput }],
      });
      await saveState();
    }
  }
};

export default agentLoop;

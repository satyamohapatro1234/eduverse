import { app, shell, BrowserWindow, Menu, MenuItemConstructorOptions } from 'electron'
import { join } from 'path'
import { spawn, ChildProcess } from 'child_process'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { autoUpdater } from 'electron-updater'
import icon from '../../resources/icon.png?asset'
import { registerIpcHandlers } from './ipc-handlers'
import { IPC } from '../shared/ipc-types'

// ── Sentry (P8-21) ────────────────────────────────────────────────────────────
function initSentry() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Sentry = require('@sentry/electron/main')
    Sentry.init({
      dsn: process.env.SENTRY_DSN ?? '',
      environment: is.dev ? 'development' : 'production',
    })
  } catch { /* Sentry optional — skip if not configured */ }
}

// ── Auto-updater (P8-24) ──────────────────────────────────────────────────────
function setupAutoUpdater() {
  if (is.dev) return  // skip updates in dev mode
  autoUpdater.autoDownload    = true
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('update-available', (info) => {
    console.log('[Updater] Update available:', info.version)
  })
  autoUpdater.on('update-downloaded', () => {
    console.log('[Updater] Update downloaded — will install on next quit')
  })
  autoUpdater.on('error', (err) => {
    console.error('[Updater] Error:', err.message)
  })

  // Check silently in background
  setTimeout(() => autoUpdater.checkForUpdatesAndNotify().catch(() => {}), 10_000)
}

// ── Ollama auto-start ─────────────────────────────────────────────────────────
let ollamaProcess: ChildProcess | null = null

async function ensureOllama(): Promise<void> {
  // Check if already running
  try {
    const res = await fetch('http://localhost:11434/api/tags', { signal: AbortSignal.timeout(2000) })
    if (res.ok) { console.log('[Ollama] Already running ✓'); return }
  } catch { /* not running — start it */ }

  const ollamaExe = process.platform === 'win32' ? 'ollama.exe' : 'ollama'
  try {
    ollamaProcess = spawn(ollamaExe, ['serve'], {
      detached: false,
      stdio: 'ignore',
    })
    ollamaProcess.on('error', (err) => {
      console.warn('[Ollama] Could not start:', err.message)
      ollamaProcess = null
    })
    ollamaProcess.on('exit', (code) => {
      console.log('[Ollama] Process exited code=' + code)
      ollamaProcess = null
    })
    console.log('[Ollama] Server started (PID:', ollamaProcess.pid, ')')
  } catch (err) {
    console.warn('[Ollama] spawn failed:', err)
  }
}

function stopOllama(): void {
  if (ollamaProcess && !ollamaProcess.killed) {
    ollamaProcess.kill()
    ollamaProcess = null
  }
}

// ── Python backend child process ─────────────────────────────────────────────
let pythonProcess: ChildProcess | null = null
let pythonRestartCount = 0
const MAX_PYTHON_RESTARTS = 5   // P8-10: auto-restart on crash

function startPythonBackend(): void {
  const pythonDir = is.dev
    ? join(__dirname, '../../python')
    : join(process.resourcesPath, 'python')

  const pythonExe = process.platform === 'win32' ? 'python' : 'python3'

  const userData  = app.getPath('userData')
  const vaultDir  = join(userData, 'vault')
  const chromaDir = join(userData, 'chroma')

  pythonProcess = spawn(pythonExe, ['main.py'], {
    cwd: pythonDir,
    env: {
      ...process.env,
      PYTHONIOENCODING:  'utf-8',
      PYTHONUTF8:        '1',
      EDUVEX_PORT:       '7432',
      EDUVEX_VAULT_DIR:  vaultDir,
      EDUVEX_CHROMA_DIR: chromaDir,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  pythonProcess.stdout?.on('data', (d) => {
    console.log('[Python]', d.toString().trim())
  })
  pythonProcess.stderr?.on('data', (d) => {
    console.error('[Python ERR]', d.toString().trim())
  })

  // P8-10: Auto-restart on unexpected crash (not on intentional kill)
  pythonProcess.on('exit', (code, signal) => {
    console.log(`[Python] exited — code=${code} signal=${signal}`)
    pythonProcess = null

    const isIntentional = signal === 'SIGTERM' || signal === 'SIGKILL' || code === 0
    if (!isIntentional && app.isReady() && pythonRestartCount < MAX_PYTHON_RESTARTS) {
      pythonRestartCount++
      const delay = Math.min(1000 * pythonRestartCount, 8000) // backoff 1s, 2s, …, 8s max
      console.warn(`[Python] Crashed — auto-restarting in ${delay}ms (attempt ${pythonRestartCount}/${MAX_PYTHON_RESTARTS})`)
      setTimeout(() => {
        if (app.isReady()) startPythonBackend()
      }, delay)
    } else if (pythonRestartCount >= MAX_PYTHON_RESTARTS) {
      console.error('[Python] MAX_RESTARTS reached — giving up auto-restart')
    }
  })

  pythonRestartCount = 0   // reset counter on fresh start
  console.log('[EduVex] Python backend spawned (PID:', pythonProcess.pid, ')')
}

function stopPythonBackend(): void {
  if (pythonProcess && !pythonProcess.killed) {
    pythonProcess.kill()
    pythonProcess = null
  }
}

// ── Application Menu ─────────────────────────────────────────────────────────
function buildAppMenu(win: BrowserWindow): void {
  const nav = (route: string) => () => win.webContents.send(IPC.NAVIGATE_TO, route)

  const template: MenuItemConstructorOptions[] = [
    {
      label: 'EduVex',
      submenu: [
        {
          label: 'About EduVex',
          click: nav('/about'),
        },
        { type: 'separator' },
        {
          label: 'Reset Profile & Change Class',
          click: () => {
            // Send a special IPC message to reset the student store and navigate to welcome
            win.webContents.send('eduvex:reset-profile')
          },
        },
        { type: 'separator' },
        {
          label: 'Quit',
          accelerator: process.platform === 'darwin' ? 'Cmd+Q' : 'Alt+F4',
          click: () => app.quit(),
        },
      ],
    },
    {
      label: 'Go To',
      submenu: [
        {
          label: '🏠  Home (Welcome Screen)',
          accelerator: 'CmdOrCtrl+Shift+H',
          click: nav('/'),
        },
        {
          label: '📊  Dashboard',
          accelerator: 'CmdOrCtrl+Shift+D',
          click: nav('/dashboard'),
        },
        {
          label: '📚  Learn',
          accelerator: 'CmdOrCtrl+Shift+L',
          click: nav('/learn'),
        },
        {
          label: '📈  Progress',
          click: nav('/progress'),
        },
        {
          label: '🔍  Explore',
          click: nav('/explore'),
        },
        {
          label: '⚙️  Settings',
          click: nav('/settings'),
        },
        { type: 'separator' },
        {
          label: '🔁  Force Reload → Home',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => {
            // Full renderer reload — resets all React state, starts back at #/
            win.webContents.reload()
          },
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => win.webContents.reload(),
        },
        {
          label: 'Toggle Developer Tools',
          accelerator: 'F12',
          click: () => win.webContents.toggleDevTools(),
        },
        { type: 'separator' },
        {
          label: 'Zoom In',
          accelerator: 'CmdOrCtrl+Equal',
          click: () => {
            const z = win.webContents.getZoomLevel()
            win.webContents.setZoomLevel(Math.min(z + 0.5, 3))
          },
        },
        {
          label: 'Zoom Out',
          accelerator: 'CmdOrCtrl+Minus',
          click: () => {
            const z = win.webContents.getZoomLevel()
            win.webContents.setZoomLevel(Math.max(z - 0.5, -2))
          },
        },
        {
          label: 'Actual Size',
          accelerator: 'CmdOrCtrl+0',
          click: () => win.webContents.setZoomLevel(0),
        },
      ],
    },
    {
      label: 'Window',
      submenu: [
        {
          label: 'Minimize',
          accelerator: 'CmdOrCtrl+M',
          click: () => win.minimize(),
        },
        {
          label: 'Maximize / Restore',
          click: () => win.isMaximized() ? win.unmaximize() : win.maximize(),
        },
      ],
    },
  ]

  const menu = Menu.buildFromTemplate(template)
  Menu.setApplicationMenu(menu)
}


function createWindow(): void {
  // EduVex — frameless premium window
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    frame: true,            // native frame with menu bar (File, View, Go To, Window)
    autoHideMenuBar: false, // always-visible native menu bar
    backgroundColor: '#0A0A0F',
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.eduvex.app')

  // P8-21: Sentry crash reporting
  initSentry()

  // Default open or close DevTools by F12 in development
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Start Ollama (required for LLM lesson generation)
  ensureOllama()

  // Start Python AI backend
  startPythonBackend()

  // Register all EduVex IPC handlers
  registerIpcHandlers()

  // P8-24: Auto-updater (checks after window opens)
  setupAutoUpdater()

  createWindow()

  // Build the native application menu with navigation shortcuts
  const mainWin = BrowserWindow.getAllWindows()[0]
  if (mainWin) buildAppMenu(mainWin)

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  stopPythonBackend()
  stopOllama()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  stopPythonBackend()
  stopOllama()
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.

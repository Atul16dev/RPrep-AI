const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const backendDir = path.join(rootDir, "Backend");
const frontendDir = path.join(rootDir, "Frontend");
const viteBin = path.join(frontendDir, "node_modules", "vite", "bin", "vite.js");
const backendNodeModules = path.join(backendDir, "node_modules");

const COLORS = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
  magenta: "\x1b[35m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
};

function stripAnsi(text) {
  return text.replace(/\x1b\[[0-9;]*m/g, "");
}

function readConfiguredBackendPort() {
  const envPath = path.join(backendDir, ".env");
  if (!fs.existsSync(envPath)) return "3000";
  const content = fs.readFileSync(envPath, "utf8");
  const match = content.match(/^\s*PORT\s*=\s*(\d+)\s*$/m);
  return match ? match[1] : "3000";
}

function assertDependenciesInstalled() {
  const missing = [];
  if (!fs.existsSync(backendNodeModules)) missing.push("Backend");
  if (!fs.existsSync(viteBin)) missing.push("Frontend");

  if (missing.length > 0) {
    console.error(
      `${COLORS.red}Missing dependencies in: ${missing.join(", ")}.${COLORS.reset}\n` +
        `Run ${COLORS.cyan}npm run install:all${COLORS.reset} from ${rootDir} first.`
    );
    process.exit(1);
  }
}

function prefixStream(stream, label, color, onLine) {
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.trim().length > 0) {
        process.stdout.write(`${color}[${label}]${COLORS.reset} ${line}\n`);
      }
      if (onLine) onLine(stripAnsi(line));
    }
  });
  stream.on("end", () => {
    if (buffer.trim().length > 0) {
      process.stdout.write(`${color}[${label}]${COLORS.reset} ${buffer}\n`);
      if (onLine) onLine(stripAnsi(buffer));
    }
  });
}

function killProcessTree(child) {
  if (!child || child.killed || child.exitCode !== null) return;
  try {
    if (process.platform === "win32") {
      execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
      });
    } else {
      child.kill("SIGTERM");
    }
  } catch {
    // Process already exited.
  }
}

assertDependenciesInstalled();

const state = {
  backendReady: false,
  frontendReady: false,
  backendPort: readConfiguredBackendPort(),
  frontendUrl: "http://localhost:5173",
  summaryPrinted: false,
  shuttingDown: false,
};

function printUnifiedSummary() {
  if (state.summaryPrinted || !state.backendReady || !state.frontendReady) return;
  state.summaryPrinted = true;

  const backendBase = `http://localhost:${state.backendPort}`;
  const frontendBase = state.frontendUrl.replace(/\/$/, "");

  const box = [
    "",
    `${COLORS.green}${COLORS.bold}================================================================${COLORS.reset}`,
    `${COLORS.green}${COLORS.bold}  RPrep AI Dev Environment Ready (Frontend + Backend Running)  ${COLORS.reset}`,
    `${COLORS.green}${COLORS.bold}================================================================${COLORS.reset}`,
    `  ${COLORS.bold}App (Home):${COLORS.reset}       ${COLORS.cyan}${frontendBase}/${COLORS.reset}`,
    `  ${COLORS.bold}Dashboard:${COLORS.reset}        ${COLORS.cyan}${frontendBase}/dashboard${COLORS.reset}`,
    `  ${COLORS.bold}Report History:${COLORS.reset}   ${COLORS.cyan}${frontendBase}/history${COLORS.reset}`,
    `  ${COLORS.bold}Profile:${COLORS.reset}          ${COLORS.cyan}${frontendBase}/profile${COLORS.reset}`,
    `  ${COLORS.bold}Login / Sign Up:${COLORS.reset}  ${COLORS.cyan}${frontendBase}/login${COLORS.reset}  |  ${COLORS.cyan}${frontendBase}/register${COLORS.reset}`,
    `${COLORS.dim}  --------------------------------------------------------------${COLORS.reset}`,
    `  ${COLORS.bold}Backend API:${COLORS.reset}      ${COLORS.magenta}${backendBase}/api${COLORS.reset}`,
    `  ${COLORS.bold}Health Check:${COLORS.reset}     ${COLORS.magenta}${backendBase}/health${COLORS.reset}`,
    `${COLORS.green}${COLORS.bold}================================================================${COLORS.reset}`,
    `  ${COLORS.dim}Press Ctrl+C to stop both servers.${COLORS.reset}`,
    "",
  ].join("\n");

  process.stdout.write(box);
}

console.log(`${COLORS.cyan}Starting RPrep AI Backend and Frontend...${COLORS.reset}`);

const backendChild = spawn(process.execPath, ["--watch", "server.js"], {
  cwd: backendDir,
  env: { ...process.env },
  stdio: ["ignore", "pipe", "pipe"],
});

const frontendChild = spawn(process.execPath, [viteBin], {
  cwd: frontendDir,
  env: { ...process.env },
  stdio: ["ignore", "pipe", "pipe"],
});

prefixStream(backendChild.stdout, "BACKEND", COLORS.magenta, (line) => {
  const portMatch = line.match(/Server is running on port (\d+)/i);
  if (portMatch) {
    state.backendPort = portMatch[1];
    state.backendReady = true;
    printUnifiedSummary();
  }
});

prefixStream(backendChild.stderr, "BACKEND", COLORS.red);

prefixStream(frontendChild.stdout, "FRONTEND", COLORS.cyan, (line) => {
  const urlMatch = line.match(/Local:\s+(https?:\/\/[^\s]+)/i);
  if (urlMatch) {
    state.frontendUrl = urlMatch[1];
    state.frontendReady = true;
    printUnifiedSummary();
  }
});

prefixStream(frontendChild.stderr, "FRONTEND", COLORS.red);

function shutdown(exitCode = 0) {
  if (state.shuttingDown) return;
  state.shuttingDown = true;
  console.log(`\n${COLORS.yellow}Shutting down Backend and Frontend...${COLORS.reset}`);
  killProcessTree(backendChild);
  killProcessTree(frontendChild);
  process.exit(exitCode);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

backendChild.on("exit", (code) => {
  if (!state.shuttingDown) {
    console.error(`${COLORS.red}[BACKEND] exited with code ${code ?? 1}${COLORS.reset}`);
    shutdown(code ?? 1);
  }
});

frontendChild.on("exit", (code) => {
  if (!state.shuttingDown) {
    console.error(`${COLORS.red}[FRONTEND] exited with code ${code ?? 1}${COLORS.reset}`);
    shutdown(code ?? 1);
  }
});

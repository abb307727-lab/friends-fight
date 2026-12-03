
const http = require("http");
const fs = require("fs");
const path = require("path");
const WebSocket = require("ws");

const PORT = process.env.PORT || 3000;

// ไฟล์เกมอยู่ในโฟลเดอร์ index.html
const GAME_FILE = path.join(
  __dirname,
  "index.html",
  "index.html"
);

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");

  // ตรวจสอบเซิร์ฟเวอร์
  if (url.pathname === "/health") {
    const exists = fs.existsSync(GAME_FILE);

    res.writeHead(exists ? 200 : 500, {
      "Content-Type": "application/json; charset=utf-8"
    });

    return res.end(JSON.stringify({
      status: "online",
      gameFile: exists,
      filePath: GAME_FILE
    }));
  }

  // เปิดหน้าเกม
  if (
    url.pathname !== "/" &&
    url.pathname !== "/index.html"
  ) {
    res.writeHead(404);
    return res.end("Not Found");
  }

  fs.readFile(GAME_FILE, "utf8", (err, html) => {
    if (err) {
      console.error("GAME FILE ERROR:", err);

      res.writeHead(500, {
        "Content-Type": "text/plain; charset=utf-8"
      });

      return res.end(
        "Cannot load game: " + err.code
      );
    }

    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache"
    });

    res.end(html);
  });
});

// WebSocket
const wss = new WebSocket.Server({
  server,
  maxPayload: 64 * 1024
});

const rooms = new Map();

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function removePlayer(ws) {
  const code = ws.room;

  if (!code) return;

  const room = rooms.get(code);

  if (!room) {
    ws.room = null;
    return;
  }

  room.forEach(peer => {
    if (peer !== ws) {
      send(peer, {
        type: "opponent_left"
      });

      peer.room = null;
    }
  });

  rooms.delete(code);
  ws.room = null;
}

wss.on("connection", ws => {
  ws.on("message", raw => {
    let msg;

    try {
      msg = JSON.parse(raw.toString());
    } catch {
      send(ws, {
        type: "error",
        message: "ข้อมูลไม่ถูกต้อง"
      });
      return;
    }

    if (!msg || typeof msg.type !== "string") {
      return;
    }

    // สร้างห้อง
    if (msg.type === "create") {
      removePlayer(ws);

      let code;

      do {
        code = Math.random()
          .toString(36)
          .slice(2, 8)
          .toUpperCase();
      } while (rooms.has(code));

      rooms.set(code, [ws]);
      ws.room = code;

      send(ws, {
        type: "created",
        code,
        player: 1
      });

      return;
    }

    // เข้าร่วมห้อง
    if (msg.type === "join") {
      removePlayer(ws);

      const code = String(msg.code || "")
        .trim()
        .toUpperCase();

      const room = rooms.get(code);

      if (!room) {
        send(ws, {
          type: "error",
          message: "ไม่พบห้องนี้"
        });
        return;
      }

      if (room.length >= 2) {
        send(ws, {
          type: "error",
          message: "ห้องเต็มแล้ว"
        });
        return;
      }

      room.push(ws);
      ws.room = code;

      send(ws, {
        type: "joined",
        code,
        player: 2
      });

      send(room[0], {
        type: "opponent_joined"
      });

      return;
    }

    // ส่งข้อมูลระหว่างผู้เล่น
    const room = rooms.get(ws.room);

    if (!room) return;

    room.forEach(peer => {
      if (peer !== ws) {
        send(peer, {
          type: "relay",
          data: msg
        });
      }
    });
  });

  ws.on("close", () => {
    removePlayer(ws);
  });

  ws.on("error", err => {
    console.error(
      "WEBSOCKET ERROR:",
      err.message
    );
  });
});

// เปิดเซิร์ฟเวอร์
server.listen(PORT, "0.0.0.0", () => {
  console.log(
    "Friends Fight server running on port",
    PORT
  );

  console.log("Game file:", GAME_FILE);

  console.log(
    "Game file exists:",
    fs.existsSync(GAME_FILE)
  );
});

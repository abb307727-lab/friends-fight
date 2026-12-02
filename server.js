
const http = require("http");
const fs = require("fs");
const path = require("path");
const WebSocket = require("ws");

const server = http.createServer((req, res) => {
  const file = path.join(__dirname, "index.html");

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(500);
      return res.end("Cannot load game");
    }

    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8"
    });
    res.end(data);
  });
});

const wss = new WebSocket.Server({ server });
const rooms = new Map();

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

wss.on("connection", ws => {
  ws.on("message", raw => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg.type === "create") {
      const code = Math.random().toString(36)
        .slice(2, 8).toUpperCase();

      rooms.set(code, [ws]);
      ws.room = code;
      send(ws, { type: "created", code, player: 1 });
      return;
    }

    if (msg.type === "join") {
      const code = String(msg.code || "").toUpperCase();
      const room = rooms.get(code);

      if (!room) {
        send(ws, { type: "error", message: "ไม่พบห้อง" });
        return;
      }

      if (room.length >= 2) {
        send(ws, { type: "error", message: "ห้องเต็ม" });
        return;
      }

      room.push(ws);
      ws.room = code;

      send(ws, { type: "joined", code, player: 2 });
      send(room[0], { type: "opponent_joined" });
      return;
    }

    const room = rooms.get(ws.room);
    if (room) {
      room.forEach(peer => {
        if (peer !== ws) {
          send(peer, { type: "relay", data: msg });
        }
      });
    }
  });

  ws.on("close", () => {
    const room = rooms.get(ws.room);
    if (room) {
      room.forEach(peer => {
        if (peer !== ws) {
          send(peer, { type: "opponent_left" });
        }
      });
      rooms.delete(ws.room);
    }
  });
});

server.listen(process.env.PORT || 3000, "0.0.0.0");

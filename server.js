"use strict";

const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// static
app.use(express.static(path.join(__dirname, "public")));

// In-memory rooms (2 players)
const rooms = Object.create(null);

function genRoomId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  while (true) {
    let id = "";
    for (let i = 0; i < 4; i++) id += chars[Math.floor(Math.random() * chars.length)];
    if (!rooms[id]) return id;
  }
}

function rollCard() {
  return 1 + Math.floor(Math.random() * 10);
}

function safeText(x, max) {
  return String(x ?? "").trim().slice(0, max);
}

function condLabel(s) {
  switch (s.winType) {
    case "both": return "合計11 または 同じ数字";
    case "sum11": return "合計が11";
    case "same": return "同じ数字";
    case "custom": return `合計が ${Number(s.customSum || 11)}`;
    default: return "";
  }
}

function computeSuccess(a, b, s) {
  const sum = a + b;
  const same = a === b;
  switch (s.winType) {
    case "sum11": return sum === 11;
    case "same": return same;
    case "both": return sum === 11 || same;
    case "custom": return sum === Number(s.customSum || 11);
    default: return false;
  }
}

function state(roomId) {
  const r = rooms[roomId];
  if (!r) return null;
  return {
    roomId,
    hostId: r.hostId,
    phase: r.phase,
    settings: {
      ...r.settings,
      conditionLabel: condLabel(r.settings),
    },
    redraw: { ...r.redraw },
    players: Object.entries(r.players).map(([id, p]) => ({
      id,
      name: p.name,
      word: p.word || "",
      wordLocked: !!p.wordLocked,
      drawHistory: p.drawHistory || [],
      history: p.history || [],
    })),
  };
}

function broadcast(roomId) {
  io.to(roomId).emit("room:state", state(roomId));
}

function sys(roomId, text) {
  io.to(roomId).emit("chat:msg", {
    ts: Date.now(),
    name: "system",
    text,
    system: true,
  });
}

io.on("connection", (socket) => {
  socket.on("room:create", ({ name }) => {
    const roomId = genRoomId();
    const playerName = safeText(name || "Player", 20) || "Player";

    rooms[roomId] = {
      hostId: socket.id,
      phase: "lobby",
      settings: { theme: "", winType: "both", customSum: 11 },
      players: {
        [socket.id]: {
          name: playerName,
          card: null,
          word: "",
          wordLocked: false,
          drawHistory: [],
          history: [],
        },
      },
      redraw: { lastId: null, streak: 0 },
    };

    socket.join(roomId);
    socket.data.roomId = roomId;

    socket.emit("room:created", { roomId });
    sys(roomId, `👑 ${playerName} が部屋を作成しました（${roomId}）`);
    broadcast(roomId);
  });

  socket.on("room:join", ({ roomId, name }) => {
    roomId = safeText(roomId, 8).toUpperCase();
    const r = rooms[roomId];
    if (!r) return socket.emit("error:msg", "部屋が見つかりません");
    if (r.phase !== "lobby") return socket.emit("error:msg", "ゲーム中の部屋には入れません");
    if (Object.keys(r.players).length >= 2) return socket.emit("error:msg", "この部屋は満員です（2人専用）");

    const playerName = safeText(name || "Player", 20) || "Player";
    r.players[socket.id] = {
      name: playerName,
      card: null,
      word: "",
      wordLocked: false,
      drawHistory: [],
      history: [],
    };

    socket.join(roomId);
    socket.data.roomId = roomId;

    sys(roomId, `👤 ${playerName} が入室しました`);
    broadcast(roomId);
  });

  socket.on("settings:update", ({ theme, winType, customSum }) => {
    const roomId = socket.data.roomId;
    const r = rooms[roomId];
    if (!r) return;
    if (socket.id !== r.hostId) return socket.emit("error:msg", "設定はホストのみ変更できます");
    if (r.phase !== "lobby") return socket.emit("error:msg", "ゲーム開始後は設定を変更できません");

    r.settings.theme = safeText(theme, 60);
    if (["sum11", "same", "both", "custom"].includes(winType)) {
      r.settings.winType = winType;
    }

    const cs = Number(customSum);
    if (Number.isFinite(cs)) r.settings.customSum = cs;

    broadcast(roomId);
  });

  socket.on("game:start", () => {
  const roomId = socket.data.roomId;
  const r = rooms[roomId];
  if (!r) return;
  if (socket.id !== r.hostId) return socket.emit("error:msg", "開始はホストのみできます");
  if (Object.keys(r.players).length !== 2) return socket.emit("error:msg", "2人そろってから開始できます");

  r.phase = "playing";
  r.redraw = { lastId: null, streak: 0 };

  for (const pid of Object.keys(r.players)) {
    const card = rollCard();
    r.players[pid].card = card;
    r.players[pid].word = "";
    r.players[pid].wordLocked = false;
    r.players[pid].drawHistory = [card];
    r.players[pid].history = [{ card: card, word: "" }];
    io.to(pid).emit("card:mine", { card: card });
  }

  sys(roomId, `🎮 ゲーム開始！ お題：${r.settings.theme || "（未設定）"} / 条件：${condLabel(r.settings)}`);
  broadcast(roomId);
});

socket.on("card:redraw", () => {
  const roomId = socket.data.roomId;
  const r = rooms[roomId];
  if (!r) return;
  if (r.phase !== "playing") return;

  const me = r.players[socket.id];
  if (!me) return;

  if (r.redraw.lastId === socket.id && r.redraw.streak >= 3) {
    return socket.emit("error:msg", "同じ人が連続で3回までです（相手が1回引くとリセット）");
  }

  if (r.redraw.lastId === socket.id) r.redraw.streak += 1;
  else {
    r.redraw.lastId = socket.id;
    r.redraw.streak = 1;
  }

  me.card = rollCard();
  me.word = "";
  me.wordLocked = false;

  if (!Array.isArray(me.drawHistory)) me.drawHistory = [];
  me.drawHistory.push(me.card);

  if (!Array.isArray(me.history)) me.history = [];
  me.history.push({ card: me.card, word: "" });

  io.to(socket.id).emit("card:mine", { card: me.card });

  sys(roomId, `🔄 ${me.name} がカードを引き直しました`);
  broadcast(roomId);
});
  socket.on("word:submit", ({ word }) => {
  const roomId = socket.data.roomId;
  const r = rooms[roomId];
  if (!r) return;
  if (r.phase !== "playing") return socket.emit("error:msg", "いまは送信できません");

  const me = r.players[socket.id];
  if (!me) return;
  if (me.wordLocked) return socket.emit("error:msg", "表現ワードは1回だけ送信できます");

  const w = safeText(word, 60);
  if (!w) return socket.emit("error:msg", "表現ワードを入力してね");

  me.word = w;
  me.wordLocked = true;

  if (!Array.isArray(me.history)) me.history = [];
  if (me.history.length === 0) {
    me.history.push({ card: me.card, word: w });
  } else {
    me.history[me.history.length - 1].word = w;
  }

  sys(roomId, `📝 ${me.name} が表現ワードを送信しました：${w}`);
  broadcast(roomId);
});
  socket.on("game:challenge", () => {
    const roomId = socket.data.roomId;
    const r = rooms[roomId];
    if (!r) return;
    if (r.phase !== "playing") return;
    if (Object.keys(r.players).length !== 2) return;

    const ids = Object.keys(r.players);
    const p1 = r.players[ids[0]];
    const p2 = r.players[ids[1]];
    const success = computeSuccess(p1.card, p2.card, r.settings);

    r.phase = "result";

    io.to(roomId).emit("game:result", {
      success,
      theme: r.settings.theme || "（未設定）",
      condition: condLabel(r.settings),
      cards: [
  {
    name: p1.name,
    card: p1.card,
    word: p1.word || "",
    drawHistory: p1.drawHistory || [],
    history: p1.history || [],
  },
  {
    name: p2.name,
    card: p2.card,
    word: p2.word || "",
    drawHistory: p2.drawHistory || [],
    history: p2.history || [],
  }
],
      note: (!p1.word || !p2.word) ? "※表現ワードが未送信のまま挑戦しました" : ""
    });

    sys(roomId, success ? "✅ 成功！" : "❌ 失敗…");
    broadcast(roomId);
  });

  socket.on("game:reset", () => {
    const roomId = socket.data.roomId;
    const r = rooms[roomId];
    if (!r) return;
    if (socket.id !== r.hostId) return socket.emit("error:msg", "ロビーに戻すのはホストのみできます");

    r.phase = "lobby";
    r.redraw = { lastId: null, streak: 0 };

    for (const pid of Object.keys(r.players)) {
      r.players[pid].card = null;
      r.players[pid].word = "";
      r.players[pid].wordLocked = false;
      r.players[pid].drawHistory = [];
      r.players[pid].history = [];
      io.to(pid).emit("card:mine", { card: null });
    }

    sys(roomId, "🔁 ロビーに戻りました（設定変更できます）");
    broadcast(roomId);
  });

  socket.on("chat:send", ({ text }) => {
    const roomId = socket.data.roomId;
    const r = rooms[roomId];
    if (!r) return;

    const p = r.players[socket.id];
    if (!p) return;

    const msg = safeText(text, 200);
    if (!msg) return;

    io.to(roomId).emit("chat:msg", {
      ts: Date.now(),
      name: p.name,
      text: msg,
      system: false,
    });
  });

  socket.on("disconnect", () => {
    const roomId = socket.data.roomId;
    const r = rooms[roomId];
    if (!r) return;

    const leaving = r.players[socket.id];
    delete r.players[socket.id];

    const remaining = Object.keys(r.players);

    if (leaving) sys(roomId, `🚪 ${leaving.name} が退出しました`);

    if (remaining.length === 0) {
      delete rooms[roomId];
      return;
    }

    if (r.hostId === socket.id) {
      r.hostId = remaining[0];
      sys(roomId, `👑 ホストが交代しました：${r.players[r.hostId].name}`);
    }

    r.phase = "lobby";
    r.redraw = { lastId: null, streak: 0 };
    for (const pid of Object.keys(r.players)) {
      r.players[pid].card = null;
      r.players[pid].word = "";
      r.players[pid].wordLocked = false;
      r.players[pid].drawHistory = [];
      r.players[pid].history = [];
      io.to(pid).emit("card:mine", { card: null });
    }

    broadcast(roomId);
  });
});

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
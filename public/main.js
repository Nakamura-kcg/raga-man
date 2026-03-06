"use strict";

const socket = io();

function el(id){return document.getElementById(id);}
function show(id){el(id).classList.remove("hidden");}
function hide(id){el(id).classList.add("hidden");}

const nameInput = el("name");
const roomIdInput = el("roomId");
const btnCreate = el("btnCreate");
const btnJoin = el("btnJoin");

const roomShow = el("roomShow");
const btnCopy = el("btnCopy");

const playersList = el("players");
const themeInput = el("theme");
const winTypeSel = el("winType");
const customWrap = el("customWrap");
const customSumInput = el("customSum");
const btnStart = el("btnStart");
const startHint = el("startHint");

const themeShow = el("themeShow");
const condShow = el("condShow");
const myCard = el("myCard");
const btnRedraw = el("btnRedraw");
const redrawInfo = el("redrawInfo");

const wordInput = el("wordInput");
const btnWord = el("btnWord");
const wordStatus = el("wordStatus");

const btnChallenge = el("btnChallenge");

const btnReset = el("btnReset");
const resultText = el("resultText");
const themeResult = el("themeResult");
const condResult = el("condResult");
const noteResult = el("noteResult");
const cardsShow = el("cardsShow");

const chatLog = el("chatLog");
const chatText = el("chatText");
const btnSend = el("btnSend");

const chatLog2 = el("chatLog2");
const chatText2 = el("chatText2");
const btnSend2 = el("btnSend2");

const chatLog3 = el("chatLog3");
const chatText3 = el("chatText3");
const btnSend3 = el("btnSend3");

const toast = el("toast");

let myId = null;
let roomId = null;
let myPrivateCard = null;

(function parseRoomFromURL() {
  const params = new URLSearchParams(window.location.search);
  const r = (params.get("room") || "").toUpperCase().trim();
  if (r) {
    roomIdInput.value = r;
  }
})();

function toastMsg(msg){
  toast.textContent = msg;
  toast.classList.remove("hidden");
  setTimeout(function(){toast.classList.add("hidden");},2200);
}

function myName(){
  return (nameInput.value||"").trim()||"Player";
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g,function(c){
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
  });
}

function appendChat(container,m){
  if(!container)return;
  const div=document.createElement("div");
  div.className="msg"+(m.system?" system":"");
  const time=new Date(m.ts||Date.now());
  const hh=String(time.getHours()).padStart(2,"0");
  const mm=String(time.getMinutes()).padStart(2,"0");
  const who=m.system?"system":(m.name||"Player");
  div.innerHTML="<span class='muted'>["+hh+":"+mm+"]</span> <span class='who'>"+escapeHtml(who)+"</span> "+escapeHtml(m.text||"");
  container.appendChild(div);
  container.scrollTop=container.scrollHeight;
}

function switchSection(phase){
  if(phase==="lobby"){show("lobby");hide("join");hide("game");hide("result");}
  if(phase==="playing"){show("game");hide("join");hide("lobby");hide("result");}
  if(phase==="result"){show("result");hide("join");hide("lobby");hide("game");}
}

btnCreate.onclick=function(){
  socket.emit("room:create",{name:myName()});
};

btnJoin.onclick=function(){
  const rid=(roomIdInput.value||"").toUpperCase().trim();
  if(!rid)return toastMsg("ルームIDを入れてね");
  socket.emit("room:join",{roomId:rid,name:myName()});
};
btnStart.onclick=function(){
  socket.emit("game:start");
};

btnRedraw.onclick=function(){
  wordInput.value="";
  wordInput.disabled=false;
  btnWord.disabled=false;
  socket.emit("card:redraw");
};

btnWord.onclick=function(){
  socket.emit("word:submit",{word:wordInput.value});
};

btnChallenge.onclick=function(){
  socket.emit("game:challenge");
};

btnReset.onclick=function(){
  socket.emit("game:reset");
};

function sendChat(text){
  socket.emit("chat:send",{text:text});
}

btnSend.onclick=function(){
  const t=chatText.value.trim();
  if(!t)return;
  sendChat(t);
  chatText.value="";
};

chatText.onkeydown=function(e){
  if(e.key==="Enter")btnSend.click();
};

btnSend2.onclick=function(){
  const t=chatText2.value.trim();
  if(!t)return;
  sendChat(t);
  chatText2.value="";
};

chatText2.onkeydown=function(e){
  if(e.key==="Enter")btnSend2.click();
};

if(btnSend3){
btnSend3.onclick=function(){
  const t=chatText3.value.trim();
  if(!t)return;
  sendChat(t);
  chatText3.value="";
};
}

if(chatText3){
chatText3.onkeydown=function(e){
  if(e.key==="Enter")btnSend3.click();
};
}

socket.on("connect",function(){
  myId=socket.id;
});

socket.on("room:created", function(data){
  roomId = data.roomId;
  roomShow.textContent = roomId;
  history.replaceState(null, "", "/?room=" + roomId);
  switchSection("lobby");
});

socket.on("room:state",function(s){

  roomId=s.roomId;
  roomShow.textContent=roomId;

  playersList.innerHTML="";

  for(let i=0;i<s.players.length;i++){
    const p=s.players[i];
    const li=document.createElement("li");
    const crown=(p.id===s.hostId)?"👑 ":"";
    li.textContent=crown+p.name;
    playersList.appendChild(li);
  }

  const isHost=(myId && s.hostId===myId);

  themeInput.disabled=!isHost || s.phase!=="lobby";
  winTypeSel.disabled=!isHost || s.phase!=="lobby";
  customSumInput.disabled=!isHost || s.phase!=="lobby";

  btnStart.disabled=!isHost || s.phase!=="lobby" || s.players.length!==2;

  startHint.textContent=
    s.players.length!==2?"※2人そろうと開始できます":
    !isHost?"※ホストが開始できます":"";

  themeInput.value=s.settings.theme?s.settings.theme:"";
  customSumInput.value=s.settings.customSum?s.settings.customSum:11;

  themeShow.textContent=s.settings.theme||"（未設定）";
  condShow.textContent=s.settings.conditionLabel||"";

  const lastId=s.redraw ? s.redraw.lastId : null;
  const streak=s.redraw ? s.redraw.streak : 0;

  const myStreak=(lastId===myId)?streak:0;

  redrawInfo.textContent="あなたの連続引き直し："+myStreak+" / 3";

  btnRedraw.disabled=(s.phase!=="playing")||(lastId===myId && streak>=3);

  if(s.phase==="playing"){

    myCard.textContent=(myPrivateCard==null)?"?":String(myPrivateCard);

    var me=null;
    for(let i=0;i<s.players.length;i++){
      if(s.players[i].id===myId){me=s.players[i];break;}
    }

    const locked=me?me.wordLocked:false;

    btnWord.disabled=locked;
    wordInput.disabled=locked;

    if(locked){
      wordInput.value=me?(me.word||wordInput.value):wordInput.value;
    }else{
      if(!me || !me.word){
        wordInput.value="";
      }
    }

    wordStatus.innerHTML="";

    for(let i=0;i<s.players.length;i++){
      const p=s.players[i];
      const li=document.createElement("li");

      const status=p.wordLocked?"✅ 送信済み":"⌛ 未送信";
      const word=p.wordLocked?("「"+p.word+"」"):"";

      li.textContent=p.name+"："+status+" "+word;
      wordStatus.appendChild(li);
    }
  }

  switchSection(s.phase);
});

socket.on("card:mine",function(data){
  myPrivateCard=data.card;
  myCard.textContent=(data.card==null)?"?":String(data.card);
  wordInput.value="";
});

socket.on("chat:msg",function(m){
  appendChat(chatLog,m);
  appendChat(chatLog2,m);
  appendChat(chatLog3,m);
});

socket.on("game:result", function(data){
  resultText.textContent = data.success ? "✅ 成功！" : "❌ 失敗…";
  themeResult.textContent = data.theme;
  condResult.textContent = data.condition;
  noteResult.textContent = data.note || "";

  const lines = [
    "<div class='msg'>結果：<b>" + (data.success ? "成功" : "失敗") + "</b></div>",
    "<hr style='border:0;border-top:1px solid #1a2448;margin:10px 0;'>"
  ];

  for (let i = 0; i < data.cards.length; i++) {
    const c = data.cards[i];

    let timeline = "";
    if (c.history && c.history.length) {
      for (let j = 0; j < c.history.length; j++) {
        const h = c.history[j];
        timeline +=
          "<div class='msg'>" +
          (j + 1) + "回目：数字 <b>" + h.card + "</b> ／ ワード <b>" +
          escapeHtml(h.word || "（未提示）") +
          "</b></div>";
      }
    } else {
      timeline = "<div class='msg'>履歴なし</div>";
    }

    lines.push(
      "<div class='subcard' style='margin-top:10px'>" +
      "<div class='msg'><span class='who'>" + escapeHtml(c.name) + "</span></div>" +
      "<div class='msg'>最終カード：<b>" + c.card + "</b></div>" +
      "<div class='msg'>最終ワード：<b>" + escapeHtml(c.word || "（未送信）") + "</b></div>" +
      "<div class='msg'>履歴：</div>" +
      timeline +
      "</div>"
    );
  }

  cardsShow.innerHTML = lines.join("");
  switchSection("result");
});

socket.on("error:msg",function(msg){
  toastMsg(msg);
});
btnCopy.onclick = function () {
  if (!roomId) return;

  const url = window.location.origin + "/?room=" + roomId;

  navigator.clipboard.writeText(url)
    .then(function () {
      toastMsg("招待URLをコピーしました");
    })
    .catch(function () {
      prompt("これをコピーしてください", url);
    });
};
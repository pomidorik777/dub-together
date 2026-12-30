const state = {
  screen: 'homeScreen',
  playerName: localStorage.getItem('dub-name') || '',
  roomCode: '',
  category: 'mix',
  players: [],
  round: 1,
  score: 0,
  submissions: [],
  recording: false,
  mediaRecorder: null,
  chunks: [],
  timer: null,
  seconds: 45,
  peer: null,
  connections: [],
  isHost: false,
  connected: false,
};

const scenes = {
  mix: [
    { title: 'Неловкая встреча', description: 'Двое незнакомцев одновременно тянутся к последнему круассану.', hint: 'сделай вид, что всё под контролем', visual: '🥐' },
    { title: 'Кот всё понял', description: 'Кот услышал ваш разговор и теперь смотрит слишком осуждающе.', hint: 'кот знает твой секрет', visual: '🐈' },
    { title: 'Опоздание века', description: 'Ты открываешь дверь на важную встречу на три часа позже.', hint: 'придумай невероятное оправдание', visual: '🚪' },
    { title: 'Таинственная кнопка', description: 'В лифте появилась кнопка, которой вчера ещё не было.', hint: 'нажми на неё с полной уверенностью', visual: '🔴' },
    { title: 'Слишком честный робот', description: 'Домашний робот впервые решил высказать своё мнение.', hint: 'у него накопилось за год', visual: '🤖' },
  ],
  films: [
    { title: 'Финал фильма', description: 'Герой наконец добрался до злодея, но забыл, зачем пришёл.', hint: 'сделай драматичную паузу', visual: '🎬' },
    { title: 'Кастинг мечты', description: 'Режиссёр просит показать эмоцию, которую никто не умеет показывать.', hint: 'сыграй максимально серьёзно', visual: '🎭' },
    { title: 'Побег', description: 'Двое героев сбежали из фильма и пытаются понять, где оказались.', hint: 'объясни правила этого мира', visual: '🏃' },
    { title: 'Плохой дубль', description: 'Актёр забыл единственную реплику в самом важном моменте.', hint: 'выкрутись красиво', visual: '🎞️' },
    { title: 'Трейлер', description: 'Голос за кадром описывает обычный поход в магазин как эпический боевик.', hint: 'добавь пафоса', visual: '⚡' },
  ],
  chaos: [
    { title: 'Совет носков', description: 'Пара носков спорит, кто сегодня будет главным.', hint: 'один из них явно врет', visual: '🧦' },
    { title: 'Злой голубь', description: 'Голубь требует вернуть ему то, что вы взяли в 2014 году.', hint: 'не признавайся первым', visual: '🐦' },
    { title: 'Понедельник', description: 'Понедельник звонит тебе и хочет обсудить ваши отношения.', hint: 'это будет непростой разговор', visual: '📞' },
    { title: 'Чайник проснулся', description: 'Чайник объявляет, что больше не будет кипеть по пустякам.', hint: 'уважай его границы', visual: '🫖' },
    { title: 'Инопланетный гость', description: 'Инопланетянин просит объяснить, что такое очередь.', hint: 'не усложняй', visual: '👽' },
  ],
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function showScreen(id) {
  $$('.screen').forEach(screen => screen.classList.toggle('active', screen.id === id));
  state.screen = id;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toast.timeout);
  toast.timeout = setTimeout(() => element.classList.remove('show'), 2300);
}

function randomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

const PEER_OPTIONS = {
  host: 'peerjs-server.onrender.com',
  port: 443,
  path: '/',
  secure: true,
  debug: 2,
  config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] },
};

let peerStartupTimeout = null;

function clearPeerStartupTimeout() {
  clearTimeout(peerStartupTimeout);
  peerStartupTimeout = null;
}

function roomPeerId(code) { return `dub-together-${code.toUpperCase()}`; }

function normalizeRoomCode(value) {
  const match = String(value || '').toUpperCase().match(/[A-Z0-9]{6}/);
  return match ? match[0] : '';
}

function broadcastLobby() {
  const message = { type: 'lobby', players: state.players, roomCode: state.roomCode };
  state.connections.forEach(connection => { if (connection.open) connection.send(message); });
  renderPlayers();
}

function setLobbyStatus(text, type = '') {
  const status = $('#lobbyStatus');
  const ready = type === 'connected' && state.isHost && Boolean(state.peer?.open);
  const copyButton = $('#copyCodeButton');
  const startButton = $('#startGameButton');
  if (status) { status.textContent = text; status.className = `lobby-status ${type}`; }
  if (copyButton) { copyButton.disabled = !ready; copyButton.textContent = ready ? 'Скопировать ↗' : 'Сервер запускается…'; }
  if (startButton) { startButton.disabled = !ready; startButton.textContent = ready ? 'Начать игру →' : 'Ждём сервер…'; }
}

function handlePeerMessage(message, connection) {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'join' && state.isHost) {
    if (!state.players.some(player => player.id === message.player.id)) state.players.push(message.player);
    connection.playerId = message.player.id;
    if (!state.connections.includes(connection)) state.connections.push(connection);
    broadcastLobby();
  }
  if (message.type === 'lobby') {
    state.players = message.players || state.players;
    state.roomCode = message.roomCode || state.roomCode;
    renderPlayers();
    setLobbyStatus('Подключено к комнате · список общий', 'connected');
  }
}

function setupHostPeer() {
  if (!window.Peer || !state.roomCode) return;
  if (state.peer) state.peer.destroy();
  state.isHost = true;
  state.connected = false;
  setLobbyStatus('Комната создана · ждём игроков', 'connected');
  state.peer = new Peer(roomPeerId(state.roomCode), PEER_OPTIONS);
  peerStartupTimeout = setTimeout(() => {
    if (!state.peer?.open) {
      setLobbyStatus('Бесплатный сервер комнат сейчас спит или не отвечает · повтори попытку позже', 'error');
      toast('Комната пока не готова: сервер не ответил');
    }
  }, 30000);
  state.peer.on('open', () => { clearPeerStartupTimeout(); setLobbyStatus('Комната создана · код можно отправлять', 'connected'); });
  state.peer.on('error', error => {
    clearPeerStartupTimeout();
    console.error('PeerJS host error:', error.type, error);
    const messages = {
      'unavailable-id': 'Код занят · создай новую комнату',
      'network': 'Нет связи с сервером комнат · проверь интернет',
      'server-error': 'Сервер комнат временно недоступен · попробуй позже',
      'browser-incompatible': 'Браузер не поддерживает подключение комнат',
      'ssl-unavailable': 'Для комнат требуется защищённое HTTPS-соединение',
    };
    setLobbyStatus(messages[error.type] || `Сервер комнаты не готов (${error.type || 'ошибка сервера'})`, 'error');
  });
  state.peer.on('connection', connection => {
    state.connected = true;
    connection.on('open', () => { state.connections.push(connection); connection.on('data', message => handlePeerMessage(message, connection)); connection.send({ type: 'lobby', players: state.players, roomCode: state.roomCode }); });
    connection.on('close', () => { state.connections = state.connections.filter(item => item !== connection); });
  });
}

function setupGuestPeer() {
  if (!window.Peer || !state.roomCode) return;
  if (state.peer) state.peer.destroy();
  state.isHost = false;
  setLobbyStatus('Ищем комнату…');
  state.peer = new Peer(PEER_OPTIONS);
  state.peer.on('error', error => { console.error(error); $('#joinError').textContent = 'Не удалось подключиться: проверь код и попроси ведущего не закрывать комнату'; setLobbyStatus('Комната не найдена', 'error'); });
  state.peer.on('open', () => {
    const connection = state.peer.connect(roomPeerId(state.roomCode), { reliable: true });
    state.connections = [connection];
    const connectionTimeout = setTimeout(() => { if (!connection.open) { $('#joinError').textContent = 'Не удалось достучаться до комнаты. У ведущего в лобби должно быть написано «Комната готова»; проверь, что вкладка ведущего открыта.'; setLobbyStatus('Подключение не установлено', 'error'); } }, 20000);
    connection.on('open', () => { clearTimeout(connectionTimeout); state.connected = true; setLobbyStatus('Подключено к комнате · список общий', 'connected'); connection.send({ type: 'join', player: { name: state.playerName, id: `${state.playerName}-${Date.now()}`, host: false } }); toast('Подключение к комнате установлено'); });
    connection.on('data', message => handlePeerMessage(message, connection));
    connection.on('error', error => { console.error(error); clearTimeout(connectionTimeout); $('#joinError').textContent = 'Сервер не смог соединить игроков. У ведущего должна быть активна готовая комната.'; setLobbyStatus('Сервер не соединил игроков', 'error'); });
    connection.on('close', () => { clearTimeout(connectionTimeout); setLobbyStatus('Ведущий вышел или соединение прервано', 'error'); });
  });
}

function initials(name) { return (name || '?').trim().slice(0, 2).toUpperCase(); }

function renderPlayers() {
  $('#playerCount').textContent = state.players.length;
  $('#playersList').innerHTML = state.players.map(player => `<div class="player-chip"><span>${initials(player.name)}</span>${escapeHtml(player.name)}${player.host ? ' · ведущий' : ''}</div>`).join('');
}

function escapeHtml(text) {
  return text.replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
}

function openLobby(name) {
  state.playerName = name.trim() || 'Игрок';
  localStorage.setItem('dub-name', state.playerName);
  state.roomCode = randomCode();
  state.players = [{ name: state.playerName, host: true }];
  $('#headerAvatar').textContent = initials(state.playerName);
  $('#roomCode').textContent = state.roomCode;
  $('#roomLink').textContent = `${location.origin}${location.pathname}?room=${state.roomCode}`;
  renderPlayers();
  showScreen('lobbyScreen');
  setupHostPeer();
}

function getScene() { return scenes[state.category][state.round - 1] || scenes[state.category][0]; }

function renderScene() {
  const scene = getScene();
  $('#roundNumber').textContent = String(state.round).padStart(2, '0');
  $('#sceneTitle').textContent = scene.title;
  $('#sceneDescription').textContent = scene.description;
  $('#sceneHint').textContent = scene.hint;
  $('#myScore').textContent = state.score;
  $('#croissant')?.remove();
  const emoji = $('#sceneVisual .croissant');
  if (emoji) emoji.textContent = scene.visual;
  $('#roundResult').classList.remove('show');
  $('#lineInput').value = '';
  $('#recordStatus').textContent = 'Микрофон не включён · можно записать дубль';
  $('#recordingAudio').hidden = true;
  $('#submitButton').disabled = false;
  startTimer();
}

function startGame() {
  state.round = 1;
  state.score = 0;
  state.submissions = [];
  showScreen('gameScreen');
  renderScene();
}

function startTimer() {
  clearInterval(state.timer);
  state.seconds = 45;
  updateTimer();
  state.timer = setInterval(() => {
    state.seconds -= 1;
    updateTimer();
    if (state.seconds <= 0) { clearInterval(state.timer); submitLine(true); }
  }, 1000);
}

function updateTimer() {
  $('#timerValue').textContent = state.seconds;
  $('#timerProgress').style.strokeDashoffset = String(113 - (113 * state.seconds / 45));
  if (state.seconds <= 10) $('#timerProgress').style.stroke = 'var(--orange)';
  else $('#timerProgress').style.stroke = 'var(--lime)';
}

async function toggleRecording() {
  if (state.recording) {
    state.mediaRecorder?.stop();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    toast('Запись недоступна — напиши реплику ниже');
    $('#lineInput').focus();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.chunks = [];
    state.mediaRecorder = new MediaRecorder(stream);
    state.mediaRecorder.ondataavailable = event => state.chunks.push(event.data);
    state.mediaRecorder.onstop = () => {
      stream.getTracks().forEach(track => track.stop());
      const blob = new Blob(state.chunks, { type: 'audio/webm' });
      $('#recordingAudio').src = URL.createObjectURL(blob);
      $('#recordingAudio').hidden = false;
      state.recording = false;
      $('#recordButton').classList.remove('recording');
      $('#recordLabel').textContent = 'Записать заново';
      $('#recordStatus').textContent = 'Дубль записан · прослушай или отправь его';
    };
    state.mediaRecorder.start();
    state.recording = true;
    $('#recordButton').classList.add('recording');
    $('#recordLabel').textContent = 'Остановить запись';
    $('#recordStatus').textContent = 'Записываем… говори громче!';
  } catch (error) {
    toast('Доступ к микрофону не получен');
  }
}

function submitLine(auto = false) {
  if ($('#roundResult').classList.contains('show')) return;
  if (state.recording) { toggleRecording(); return; }
  const text = $('#lineInput').value.trim();
  const hasAudio = !$('#recordingAudio').hidden;
  if (!text && !hasAudio && !auto) { toast('Запиши голос или напиши реплику'); $('#lineInput').focus(); return; }
  clearInterval(state.timer);
  state.submissions.push({ name: state.playerName, text: text || 'Голосовой дубль', score: Math.floor(Math.random() * 5) + 1 });
  $('#resultTitle').textContent = auto ? 'Время вышло!' : ['Вот это подача!', 'Дубль принят!', 'Киношно!', 'Зал аплодирует!'][Math.floor(Math.random() * 4)];
  $('#resultText').textContent = auto ? 'Следующий раз успеешь придумать ещё смешнее.' : 'Твой дубль отправлен. Время оценить остальных.';
  state.score += 1 + Math.floor(Math.random() * 3);
  $('#myScore').textContent = state.score;
  $('#roundResult').classList.add('show');
}

function nextRound() {
  if (state.round >= 5) { showResults(); return; }
  state.round += 1;
  renderScene();
}

function showResults() {
  clearInterval(state.timer);
  const results = [...state.players.map(player => ({ name: player.name, score: Math.floor(Math.random() * 12) + 8 })), { name: state.playerName, score: state.score + 10 }];
  const unique = results.filter((item, index, list) => list.findIndex(other => other.name === item.name) === index).sort((a, b) => b.score - a.score).slice(0, 3);
  const medals = ['🥇', '🥈', '🥉'];
  const classes = ['first', 'second', 'third'];
  $('#podium').innerHTML = unique.map((player, index) => `<div class="podium-place ${classes[index]}"><div class="podium-medal">${medals[index]}</div><div class="podium-name">${escapeHtml(player.name)}</div><div class="podium-points">${player.score} очков</div></div>`).join('');
  showScreen('resultsScreen');
}

async function copyCode() {
  try { await navigator.clipboard.writeText(`${state.roomCode} — ${location.origin}${location.pathname}?room=${state.roomCode}`); toast('Код и ссылка скопированы'); }
  catch { toast(`Код комнаты: ${state.roomCode}`); }
}

function leaveRoom() { clearInterval(state.timer); clearPeerStartupTimeout(); state.connections.forEach(connection => connection.close?.()); state.connections = []; state.peer?.destroy(); state.peer = null; showScreen('homeScreen'); }

$$('[data-action]').forEach(button => button.addEventListener('click', () => {
  const action = button.dataset.action;
  if (action === 'rules') $('#rulesModal').classList.remove('hidden');
  if (action === 'close-rules') $('#rulesModal').classList.add('hidden');
  if (action === 'home') { $('#rulesModal').classList.add('hidden'); leaveRoom(); }
  if (action === 'create-room') showScreen('setupScreen');
  if (action === 'join-open') showScreen('joinScreen');
  if (action === 'create-lobby') openLobby($('#hostName').value);
  if (action === 'copy-code') copyCode();
  if (action === 'add-bot') { if (state.players.length < 8) { state.players.push({ name: ['Аня', 'Марк', 'Соня', 'Костя', 'Лера', 'Илья'][state.players.length - 1] || `Игрок ${state.players.length + 1}` }); renderPlayers(); } else toast('В комнате уже максимум игроков'); }
  if (action === 'start-game') startGame();
  if (action === 'leave-room') leaveRoom();
  if (action === 'record') toggleRecording();
  if (action === 'submit-line') submitLine();
  if (action === 'next-round') nextRound();
  if (action === 'play-again') startGame();
}));

$$('.category').forEach(category => category.addEventListener('click', () => { $$('.category').forEach(item => item.classList.remove('active')); category.classList.add('active'); state.category = category.dataset.category; }));
$('#joinCode').addEventListener('input', event => { event.target.value = normalizeRoomCode(event.target.value); });
const joinButton = document.querySelector('[data-action="join-room"]');
joinButton.addEventListener('click', () => {
  const code = normalizeRoomCode($('#joinCode').value);
  $('#joinCode').value = code;
  if (code.length !== 6) { $('#joinError').textContent = 'Код должен состоять из 6 символов'; return; }
  const name = $('#joinName').value.trim() || 'Игрок';
  state.roomCode = code;
  state.playerName = name;
  state.players = [{ name, host: false }];
  $('#headerAvatar').textContent = initials(name);
  $('#roomCode').textContent = code;
  $('#roomLink').textContent = `${location.origin}${location.pathname}?room=${code}`;
  $('#joinError').textContent = '';
  renderPlayers();
  showScreen('lobbyScreen');
  setupGuestPeer();
  toast('Подключаемся к комнате…');
});

window.addEventListener('keydown', event => { if (event.key === 'Escape') $('#rulesModal').classList.add('hidden'); });
const params = new URLSearchParams(location.search);
if (params.get('room')) { $('#joinCode').value = normalizeRoomCode(params.get('room')); showScreen('joinScreen'); }
$('#headerAvatar').textContent = initials(state.playerName);

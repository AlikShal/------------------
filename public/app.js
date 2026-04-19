const startButton = document.getElementById("startButton");
const stopButton = document.getElementById("stopButton");
const newChatButton = document.getElementById("newChatButton");
const statusPill = document.getElementById("statusPill");
const statusText = document.getElementById("statusText");
const messageEl = document.getElementById("message");
const chatTitleEl = document.getElementById("chatTitle");
const chatListEl = document.getElementById("chatList");
const historyListEl = document.getElementById("historyList");
const emptyHistoryEl = document.getElementById("emptyHistory");
const remoteAudio = document.getElementById("remoteAudio");

const STORAGE_KEY = "realtime-voice-assistant-chats-v1";
const DEFAULT_CHAT_TITLE = "New Chat";
const MEMORY_TURNS = 4;
const MAX_MEMORY_MESSAGES = MEMORY_TURNS * 2;

let peerConnection = null;
let dataChannel = null;
let localStream = null;
let isStopping = false;
let shouldSeedMemory = false;
let hasSeededMemory = false;

const appState = loadChatState();

ensureActiveChat();
renderChatList();
renderConversation();
setStatus("disconnected", "Disconnected");
setButtons(false);
setMessage(getIdleMessage());

function logDebug(message, payload) {
  if (payload === undefined) {
    console.log(`[realtime] ${message}`);
    return;
  }

  console.log(`[realtime] ${message}`, payload);
}

function setStatus(state, label) {
  statusPill.className = `status-pill ${state}`;
  statusText.textContent = label;
}

function setMessage(text) {
  messageEl.textContent = text;
}

function setButtons(isRunning) {
  startButton.disabled = isRunning;
  stopButton.disabled = !isRunning;
}

function now() {
  return Date.now();
}

function generateId() {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }

  return `id_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function normalizeText(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

function createChat() {
  const timestamp = now();

  return {
    id: generateId(),
    title: DEFAULT_CHAT_TITLE,
    createdAt: timestamp,
    updatedAt: timestamp,
    messages: []
  };
}

function loadChatState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      return {
        chats: [createChat()],
        activeChatId: null
      };
    }

    const parsed = JSON.parse(raw);
    const chats = Array.isArray(parsed.chats)
      ? parsed.chats
          .map((chat) => ({
            id: chat.id || generateId(),
            title: normalizeText(chat.title) || DEFAULT_CHAT_TITLE,
            createdAt: Number(chat.createdAt) || now(),
            updatedAt: Number(chat.updatedAt) || Number(chat.createdAt) || now(),
            messages: Array.isArray(chat.messages)
              ? chat.messages
                  .map((message) => ({
                    id: message.id || generateId(),
                    role: message.role === "assistant" ? "assistant" : "user",
                    text: normalizeText(message.text),
                    createdAt: Number(message.createdAt) || now(),
                    sourceItemId: message.sourceItemId || null
                  }))
                  .filter((message) => message.text)
              : []
          }))
          .filter((chat) => chat.id)
      : [];

    return {
      chats: chats.length ? chats : [createChat()],
      activeChatId: parsed.activeChatId || null
    };
  } catch (error) {
    console.warn("Failed to load chats from localStorage:", error);

    return {
      chats: [createChat()],
      activeChatId: null
    };
  }
}

function saveChatState() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      chats: appState.chats,
      activeChatId: appState.activeChatId
    })
  );
}

function ensureActiveChat() {
  if (!appState.chats.length) {
    appState.chats.push(createChat());
  }

  const current = appState.chats.find((chat) => chat.id === appState.activeChatId);

  if (!current) {
    appState.activeChatId = appState.chats[0].id;
  }
}

function getActiveChat() {
  ensureActiveChat();
  return appState.chats.find((chat) => chat.id === appState.activeChatId) || null;
}

function getIdleMessage() {
  const activeChat = getActiveChat();

  if (activeChat?.messages.length) {
    return 'Saved chat loaded. Press "Start Talking" to continue.';
  }

  return 'Press "Start Talking" and allow microphone access.';
}

function buildChatTitle(text) {
  const title = normalizeText(text).slice(0, 48);
  return title.length === 48 ? `${title}...` : title || DEFAULT_CHAT_TITLE;
}

function formatTimestamp(timestamp) {
  return new Date(timestamp).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function getChatPreview(chat) {
  const lastMessage = chat.messages[chat.messages.length - 1];
  return lastMessage ? lastMessage.text : "No saved messages yet.";
}

function renderChatList() {
  chatListEl.textContent = "";

  const chats = [...appState.chats].sort((a, b) => b.updatedAt - a.updatedAt);

  for (const chat of chats) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    const name = document.createElement("span");
    const preview = document.createElement("span");
    const meta = document.createElement("span");

    button.type = "button";
    button.className = "chat-button";
    button.dataset.chatId = chat.id;

    if (chat.id === appState.activeChatId) {
      button.classList.add("active");
    }

    name.className = "chat-name";
    name.textContent = chat.title;

    preview.className = "chat-preview";
    preview.textContent = getChatPreview(chat);

    meta.className = "chat-meta";
    meta.textContent = `${chat.messages.length} message${chat.messages.length === 1 ? "" : "s"} | ${formatTimestamp(chat.updatedAt)}`;

    button.append(name, preview, meta);
    item.append(button);
    chatListEl.append(item);
  }
}

function renderConversation() {
  const activeChat = getActiveChat();

  chatTitleEl.textContent = activeChat.title;
  historyListEl.textContent = "";

  if (!activeChat.messages.length) {
    emptyHistoryEl.hidden = false;
    return;
  }

  emptyHistoryEl.hidden = true;

  for (const entry of activeChat.messages) {
    const article = document.createElement("article");
    const role = document.createElement("div");
    const text = document.createElement("div");
    const time = document.createElement("div");

    article.className = `history-item ${entry.role}`;

    role.className = "history-role";
    role.textContent = entry.role === "assistant" ? "Assistant" : "You";

    text.className = "history-text";
    text.textContent = entry.text;

    time.className = "history-time";
    time.textContent = formatTimestamp(entry.createdAt);

    article.append(role, text, time);
    historyListEl.append(article);
  }
}

function saveMessageToActiveChat(role, text, sourceItemId = null) {
  const chat = getActiveChat();
  const normalizedText = normalizeText(text);

  if (!chat || !normalizedText) {
    return;
  }

  if (sourceItemId && chat.messages.some((message) => message.sourceItemId === sourceItemId)) {
    return;
  }

  chat.messages.push({
    id: generateId(),
    role,
    text: normalizedText,
    createdAt: now(),
    sourceItemId
  });

  chat.updatedAt = now();

  if (role === "user" && chat.title === DEFAULT_CHAT_TITLE) {
    chat.title = buildChatTitle(normalizedText);
  }

  saveChatState();
  renderChatList();
  renderConversation();
}

function getMemoryMessages(chat) {
  return chat.messages
    .filter((message) => message.role === "user" || message.role === "assistant")
    .slice(-MAX_MEMORY_MESSAGES);
}

function restoreChatMemory() {
  const activeChat = getActiveChat();
  const memoryMessages = getMemoryMessages(activeChat);

  if (!memoryMessages.length) {
    return 0;
  }

  for (const entry of memoryMessages) {
    sendClientEvent({
      type: "conversation.item.create",
      item: {
        type: "message",
        role: entry.role,
        status: "completed",
        content: [
          entry.role === "assistant"
            ? {
                type: "output_text",
                text: entry.text
              }
            : {
                type: "input_text",
                text: entry.text
              }
        ]
      }
    });
  }

  return memoryMessages.length;
}

function stopLocalTracks() {
  if (!localStream) {
    return;
  }

  for (const track of localStream.getTracks()) {
    track.stop();
  }

  localStream = null;
}

function closeDataChannel() {
  if (!dataChannel) {
    return;
  }

  dataChannel.onopen = null;
  dataChannel.onmessage = null;
  dataChannel.onerror = null;
  dataChannel.onclose = null;

  try {
    dataChannel.close();
  } catch (error) {
    console.warn("Data channel close failed:", error);
  }

  dataChannel = null;
}

function closePeerConnection() {
  if (!peerConnection) {
    return;
  }

  peerConnection.ontrack = null;
  peerConnection.onconnectionstatechange = null;
  peerConnection.oniceconnectionstatechange = null;

  try {
    peerConnection.close();
  } catch (error) {
    console.warn("Peer connection close failed:", error);
  }

  peerConnection = null;
}

async function stopSession(options = {}) {
  const {
    state = "disconnected",
    label = "Disconnected",
    message = 'Session stopped. Press "Start Talking" to connect again.'
  } = options;

  if (isStopping) {
    return;
  }

  isStopping = true;
  shouldSeedMemory = false;
  hasSeededMemory = false;
  logDebug("Stopping realtime session.");

  closeDataChannel();
  closePeerConnection();
  stopLocalTracks();

  remoteAudio.pause();
  remoteAudio.srcObject = null;

  setButtons(false);
  setStatus(state, label);
  setMessage(message);

  isStopping = false;
}

async function getEphemeralKey() {
  const response = await fetch("/token");
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Could not create an ephemeral token.");
  }

  const ephemeralKey = data.value || data.client_secret?.value;

  if (!ephemeralKey) {
    throw new Error("Token endpoint did not return a client secret.");
  }

  return ephemeralKey;
}

function waitForIceGatheringComplete(pc) {
  if (pc.iceGatheringState === "complete") {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    function checkState() {
      if (pc.iceGatheringState === "complete") {
        pc.removeEventListener("icegatheringstatechange", checkState);
        resolve();
      }
    }

    pc.addEventListener("icegatheringstatechange", checkState);
  });
}

function sendClientEvent(event) {
  if (!dataChannel || dataChannel.readyState !== "open") {
    return;
  }

  dataChannel.send(JSON.stringify(event));
}

function handleServerEvent(rawEvent) {
  const event = JSON.parse(rawEvent.data);
  logDebug(`Server event: ${event.type}`, event);

  switch (event.type) {
    case "session.created":
      break;

    case "session.updated": {
      if (shouldSeedMemory && !hasSeededMemory) {
        const restoredCount = restoreChatMemory();

        shouldSeedMemory = false;
        hasSeededMemory = true;
        setStatus("connected", "Connected");

        if (restoredCount) {
          setMessage(
            `Connected. Restored ${Math.min(MEMORY_TURNS, Math.ceil(restoredCount / 2))} recent exchange(s) from this chat.`
          );
        } else {
          setMessage("Connected. Start speaking naturally.");
        }
      }
      break;
    }

    case "input_audio_buffer.speech_started":
      setStatus("listening", "Listening");
      setMessage("Listening...");
      break;

    case "input_audio_buffer.speech_stopped":
      setStatus("connected", "Connected");
      setMessage("Processing what you said...");
      break;

    case "conversation.item.input_audio_transcription.completed":
      if (event.transcript) {
        saveMessageToActiveChat("user", event.transcript, event.item_id);
        setMessage(`You: ${event.transcript}`);
      }
      break;

    case "response.created":
      setStatus("connected", "Connected");
      setMessage("Assistant is responding...");
      break;

    case "response.output_audio_transcript.done":
      if (event.transcript) {
        saveMessageToActiveChat("assistant", event.transcript, event.item_id);
        setMessage(`Assistant: ${event.transcript}`);
      }
      break;

    case "response.done":
      setStatus("connected", "Connected");
      break;

    case "error":
      console.error("Realtime server error:", event);
      setStatus("error", "Disconnected");
      setMessage(event.error?.message || "The realtime session returned an error.");
      break;

    default:
      break;
  }
}

async function startSession() {
  if (peerConnection) {
    return;
  }

  setButtons(true);
  setStatus("connected", "Connecting");
  setMessage("Requesting microphone permission...");
  shouldSeedMemory = false;
  hasSeededMemory = false;
  logDebug("Starting realtime session.");

  try {
    if (!window.RTCPeerConnection) {
      throw new Error("This browser does not support WebRTC.");
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser does not support microphone access.");
    }

    const ephemeralKey = await getEphemeralKey();
    logDebug("Received ephemeral client secret from backend.");

    localStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });
    logDebug("Microphone permission granted.");

    peerConnection = new RTCPeerConnection();

    peerConnection.ontrack = async (event) => {
      remoteAudio.srcObject = event.streams[0];

      try {
        await remoteAudio.play();
      } catch (error) {
        console.warn("Autoplay failed:", error);
        setMessage("Connected, but the browser blocked audio autoplay. Interact with the page and try again.");
      }
    };

    peerConnection.onconnectionstatechange = () => {
      if (!peerConnection) {
        return;
      }

      const { connectionState } = peerConnection;
      logDebug(`Peer connection state: ${connectionState}`);

      if (connectionState === "connected") {
        setStatus("connected", "Connected");
      }

      if (connectionState === "failed" || connectionState === "closed" || connectionState === "disconnected") {
        if (!isStopping) {
          setStatus("disconnected", "Disconnected");
        }
      }
    };

    peerConnection.oniceconnectionstatechange = () => {
      if (!peerConnection) {
        return;
      }

      logDebug(`ICE connection state: ${peerConnection.iceConnectionState}`);
    };

    for (const track of localStream.getTracks()) {
      peerConnection.addTrack(track, localStream);
    }

    dataChannel = peerConnection.createDataChannel("oai-events");
    dataChannel.onmessage = handleServerEvent;
    dataChannel.onerror = (error) => {
      console.error("Data channel error:", error);
      setMessage("The realtime data channel encountered an error.");
    };
    dataChannel.onclose = () => {
      logDebug("Data channel closed.");
    };
    dataChannel.onopen = () => {
      logDebug("Data channel open.");
      shouldSeedMemory = true;

      sendClientEvent({
        type: "session.update",
        session: {
          type: "realtime",
          model: "gpt-4o-realtime-preview",
          output_modalities: ["audio"],
          instructions:
            "You are a helpful voice assistant. Continue the selected browser chat naturally, remember the recent turns that were restored, and respond conversationally and briefly.",
          audio: {
            input: {
              turn_detection: {
                type: "semantic_vad"
              },
              transcription: {
                model: "gpt-4o-mini-transcribe"
              }
            },
            output: {
              voice: "alloy"
            }
          }
        }
      });

      setMessage("Connecting to OpenAI and restoring chat memory...");
    };

    const offer = await peerConnection.createOffer({
      offerToReceiveAudio: true
    });
    await peerConnection.setLocalDescription(offer);
    await waitForIceGatheringComplete(peerConnection);

    const sdpResponse = await fetch("https://api.openai.com/v1/realtime/calls", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ephemeralKey}`,
        "Content-Type": "application/sdp"
      },
      body: peerConnection.localDescription.sdp
    });

    const answerSdp = await sdpResponse.text();

    if (!sdpResponse.ok) {
      throw new Error(answerSdp || "Failed to connect to the Realtime API.");
    }

    await peerConnection.setRemoteDescription({
      type: "answer",
      sdp: answerSdp
    });

    logDebug("Realtime WebRTC session established.");
    setStatus("connected", "Connected");
  } catch (error) {
    console.error("Failed to start session:", error);
    logDebug(`Startup failed: ${error.message}`);
    await stopSession({
      state: "error",
      label: "Disconnected",
      message: error.message
    });
  }
}

async function handleNewChat() {
  if (peerConnection) {
    await stopSession({
      message: 'Started a new chat. Press "Start Talking" to connect again.'
    });
  }

  const chat = createChat();
  appState.chats.unshift(chat);
  appState.activeChatId = chat.id;
  saveChatState();
  renderChatList();
  renderConversation();
  setMessage('A fresh chat is ready. Press "Start Talking" when you want to begin.');
}

async function handleChatSelection(chatId) {
  if (chatId === appState.activeChatId) {
    return;
  }

  if (peerConnection) {
    await stopSession({
      message: 'Switched chats. Press "Start Talking" to reconnect with the selected chat.'
    });
  }

  appState.activeChatId = chatId;
  saveChatState();
  renderChatList();
  renderConversation();
  setMessage(getIdleMessage());
}

startButton.addEventListener("click", startSession);
stopButton.addEventListener("click", stopSession);
newChatButton.addEventListener("click", handleNewChat);

chatListEl.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-chat-id]");

  if (!button) {
    return;
  }

  handleChatSelection(button.dataset.chatId);
});

window.addEventListener("beforeunload", () => {
  stopSession();
});

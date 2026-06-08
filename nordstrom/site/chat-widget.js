// Chat Widget - injected into marketplace pages
// Reads page-level config from <script id="chat-config" type="application/json">
(function() {
  const CHAT_API = '/api/chat';
  let sessionId = null;
  let isOpen = false;
  let isLoading = false;

  // Read page config (brand, pricing, features)
  let pageConfig = {};
  try {
    const configEl = document.getElementById('chat-config');
    if (configEl) {
      pageConfig = JSON.parse(configEl.textContent);
    }
  } catch (e) {
    console.warn('chat-widget: could not parse chat-config', e);
  }

  // Fallback: try to scrape pricing from the page if not in config
  if (!pageConfig.plans) {
    const prices = [];
    document.querySelectorAll('.card-name, .card-price').forEach(el => {
      const text = el.textContent.trim();
      if (el.classList.contains('card-name')) {
        prices.push({ name: text });
      } else if (el.classList.contains('card-price') && prices.length > 0) {
        const last = prices[prices.length - 1];
        if (!last.price) last.price = text.replace(/\s+/g, '');
      }
    });
    if (prices.length > 0) {
      pageConfig.plans = prices.map(p => `${p.name}: ${p.price}`).join(', ');
    }
  }

  // Detect theme from page
  const isDark = getComputedStyle(document.body).backgroundColor.match(/^rgb\((\d+)/)?.[1] < 50;
  const theme = isDark ? 'dark' : 'light';

  // Inject CSS
  const style = document.createElement('style');
  style.textContent = `
    .chat-fab {
      position: fixed;
      bottom: 24px;
      right: 24px;
      width: 56px;
      height: 56px;
      border-radius: 50%;
      background: ${isDark ? '#0D8086' : '#0067B1'};
      border: none;
      cursor: pointer;
      box-shadow: 0 4px 16px rgba(0,0,0,0.25);
      z-index: 10000;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.2s, box-shadow 0.2s;
    }
    .chat-fab:hover {
      transform: scale(1.08);
      box-shadow: 0 6px 24px rgba(0,0,0,0.35);
    }
    .chat-fab svg { width: 26px; height: 26px; fill: white; }
    .chat-fab.open svg.icon-chat { display: none; }
    .chat-fab:not(.open) svg.icon-close { display: none; }

    .chat-window {
      position: fixed;
      bottom: 92px;
      right: 24px;
      width: 380px;
      max-height: 520px;
      border-radius: 16px;
      overflow: hidden;
      z-index: 10000;
      display: none;
      flex-direction: column;
      box-shadow: 0 8px 40px rgba(0,0,0,${isDark ? '0.5' : '0.15'});
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      background: ${isDark ? '#0D1B2E' : '#FFFFFF'};
      border: 1px solid ${isDark ? 'rgba(255,255,255,0.1)' : '#E2E8F0'};
    }
    .chat-window.open { display: flex; }

    .chat-header {
      padding: 16px 20px;
      background: ${isDark ? '#0A1628' : '#0067B1'};
      color: white;
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .chat-header-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #22C55E;
      flex-shrink: 0;
    }
    .chat-header-text h4 {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
    }
    .chat-header-text p {
      margin: 2px 0 0;
      font-size: 12px;
      opacity: 0.8;
    }

    .chat-messages {
      flex: 1;
      overflow-y: auto;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-height: 280px;
      max-height: 340px;
    }
    .chat-msg {
      max-width: 85%;
      padding: 10px 14px;
      border-radius: 14px;
      font-size: 13.5px;
      line-height: 1.5;
      word-wrap: break-word;
    }
    .chat-msg.user {
      align-self: flex-end;
      background: ${isDark ? '#1E3A5F' : '#0067B1'};
      color: white;
      border-bottom-right-radius: 4px;
    }
    .chat-msg.bot {
      align-self: flex-start;
      background: ${isDark ? '#162033' : '#F1F5F9'};
      color: ${isDark ? '#E2E8F0' : '#334155'};
      border-bottom-left-radius: 4px;
    }
    .chat-msg.bot strong { color: ${isDark ? '#fff' : '#1E293B'}; }

    .typing-indicator {
      align-self: flex-start;
      padding: 10px 14px;
      border-radius: 14px;
      background: ${isDark ? '#162033' : '#F1F5F9'};
      display: none;
      gap: 4px;
      border-bottom-left-radius: 4px;
    }
    .typing-indicator.show { display: flex; }
    .typing-dot {
      width: 7px; height: 7px; border-radius: 50%;
      background: ${isDark ? '#64748B' : '#94A3B8'};
      animation: typeBounce 1.2s infinite;
    }
    .typing-dot:nth-child(2) { animation-delay: 0.2s; }
    .typing-dot:nth-child(3) { animation-delay: 0.4s; }
    @keyframes typeBounce {
      0%, 60%, 100% { transform: translateY(0); }
      30% { transform: translateY(-4px); }
    }

    .chat-input-area {
      padding: 12px 16px;
      border-top: 1px solid ${isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0'};
      display: flex;
      gap: 8px;
      background: ${isDark ? '#0A1628' : '#FAFBFC'};
    }
    .chat-input-area input {
      flex: 1;
      padding: 10px 14px;
      border-radius: 10px;
      border: 1px solid ${isDark ? 'rgba(255,255,255,0.12)' : '#CBD5E1'};
      background: ${isDark ? '#0D1B2E' : '#FFFFFF'};
      color: ${isDark ? '#E2E8F0' : '#1E293B'};
      font-size: 13.5px;
      outline: none;
      font-family: inherit;
    }
    .chat-input-area input::placeholder { color: ${isDark ? '#475569' : '#94A3B8'}; }
    .chat-input-area input:focus { border-color: ${isDark ? '#0D8086' : '#0067B1'}; }
    .chat-input-area button {
      padding: 10px 16px;
      border-radius: 10px;
      border: none;
      background: ${isDark ? '#0D8086' : '#0067B1'};
      color: white;
      font-weight: 600;
      font-size: 13.5px;
      cursor: pointer;
      font-family: inherit;
      transition: opacity 0.2s;
    }
    .chat-input-area button:hover { opacity: 0.9; }
    .chat-input-area button:disabled { opacity: 0.5; cursor: not-allowed; }
  `;
  document.head.appendChild(style);

  // Build DOM
  const fab = document.createElement('button');
  fab.className = 'chat-fab';
  fab.innerHTML = `
    <svg class="icon-chat" viewBox="0 0 24 24"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/></svg>
    <svg class="icon-close" viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
  `;

  const win = document.createElement('div');
  win.className = 'chat-window';

  const brandName = pageConfig.brandName || 'Benefits';
  win.innerHTML = `
    <div class="chat-header">
      <div class="chat-header-dot"></div>
      <div class="chat-header-text">
        <h4>${brandName} Support</h4>
        <p>Ask about plans, pricing, or enrollment</p>
      </div>
    </div>
    <div class="chat-messages">
      <div class="chat-msg bot">Hi! I can help you with plan details, pricing, and enrollment. What can I help with?</div>
      <div class="typing-indicator">
        <div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div>
      </div>
    </div>
    <div class="chat-input-area">
      <input type="text" placeholder="Type your question..." maxlength="500">
      <button>Send</button>
    </div>
  `;

  document.body.appendChild(fab);
  document.body.appendChild(win);

  const messagesEl = win.querySelector('.chat-messages');
  const typingEl = win.querySelector('.typing-indicator');
  const inputEl = win.querySelector('input');
  const sendBtn = win.querySelector('button');

  fab.addEventListener('click', () => {
    isOpen = !isOpen;
    fab.classList.toggle('open', isOpen);
    win.classList.toggle('open', isOpen);
    if (isOpen) inputEl.focus();
  });

  function addMessage(text, role) {
    const div = document.createElement('div');
    div.className = `chat-msg ${role}`;
    // Simple markdown-like bold
    div.innerHTML = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
    messagesEl.insertBefore(div, typingEl);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  async function send() {
    const msg = inputEl.value.trim();
    if (!msg || isLoading) return;
    inputEl.value = '';
    addMessage(msg, 'user');
    isLoading = true;
    sendBtn.disabled = true;
    typingEl.classList.add('show');
    messagesEl.scrollTop = messagesEl.scrollHeight;

    try {
      const res = await fetch(CHAT_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: msg,
          sessionId,
          brand: pageConfig.brandName || undefined,
          pageContext: pageConfig
        })
      });
      const data = await res.json();
      if (data.error) {
        addMessage(data.error, 'bot');
      } else {
        sessionId = data.sessionId;
        addMessage(data.reply, 'bot');
      }
    } catch (e) {
      addMessage("Sorry, I couldn't connect. Please try again.", 'bot');
    }

    isLoading = false;
    sendBtn.disabled = false;
    typingEl.classList.remove('show');
    inputEl.focus();
  }

  sendBtn.addEventListener('click', send);
  inputEl.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
})();

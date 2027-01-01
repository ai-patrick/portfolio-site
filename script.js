// ── SCROLL NAV ──
(function() {
  const nav = document.getElementById('navbar');
  if (!nav) return;
  const THRESHOLD = 20;
  function update() {
    nav.classList.toggle('scrolled', window.scrollY > THRESHOLD);
  }
  window.addEventListener('scroll', update, { passive: true });
  update();
})();

// ── THEME TOGGLE ──
function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  const newTheme = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', newTheme);
  try { localStorage.setItem('theme', newTheme); } catch {}
}

(function() {
  try {
    const saved = localStorage.getItem('theme');
    if (saved) {
      document.documentElement.setAttribute('data-theme', saved);
    } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  } catch {}
})();

// ── SCROLL ANIMATIONS ──
(function() {
  try {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          observer.unobserve(entry.target);
        }
      });
    }, { root: null, rootMargin: '0px 0px -10% 0px', threshold: 0 }); // A share of the section may never fit on screen if it's tall

    document.querySelectorAll('section').forEach(section => {
      section.style.animation = 'none';
      section.style.opacity = '0';
      section.style.transform = 'translateY(20px)';
      section.style.transition = 'opacity 0.8s cubic-bezier(0.16, 1, 0.3, 1), transform 0.8s cubic-bezier(0.16, 1, 0.3, 1)';
      observer.observe(section);
    });

    const style = document.createElement('style');
    style.textContent = `
      section.in-view { opacity: 1 !important; transform: translateY(0) !important; }
    `;
    document.head.appendChild(style);
  } catch {}
})();

// ── SHARED PAGE WIDGETS ──
// Every page gets the chat window, chat button and scroll-to-top button from here.
const WIDGET_MARKUP = {
  chatModal: `
  <div class="chat-modal" id="chatModal" role="dialog" aria-modal="true" aria-label="Chat with Partrick">
    <div class="chat-modal-backdrop" id="chatBackdrop"></div>
    <div class="chat-modal-content">
      <header class="chat-header">
        <div class="chat-avatar">P</div>
        <div class="chat-title">
          <h3>Partrick Kilonzo Mbithi</h3>
          <span class="chat-status">Full-Stack Engineer</span>
        </div>
        <button class="chat-close" id="chatClose" aria-label="Close chat">&times;</button>
      </header>

      <div class="chat-messages" id="chatMessages" role="log" aria-live="polite">
        <div class="message assistant">
          <div class="message-avatar">P</div>
          <div class="message-bubble">
            Hi! I'm Partrick's AI assistant. Ask me about his projects, skills, experience, or writing. What would you
            like to know?
          </div>
        </div>
      </div>

      <form class="chat-input-form" id="chatForm">
        <input type="text" id="chatInput" placeholder="Ask about Partrick..." autocomplete="off" required
          maxlength="500" />
        <button type="submit" id="chatSend" aria-label="Send message">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
        </button>
      </form>
    </div>
  </div>`,
  chatTrigger: `
  <button class="chat-widget" id="chatTrigger" aria-label="Chat with Partrick">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
      stroke-linejoin="round">
      <path
        d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
    <span class="chat-label">Chat with Partrick</span>
  </button>`,
  scrollToTop: `
  <button id="scrollToTop" class="scroll-to-top" aria-label="Scroll to top">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
      stroke-linejoin="round">
      <polyline points="18 15 12 9 6 15"></polyline>
    </svg>
  </button>`,
};

// Adds only what the page doesn't already have
function createWidgets() {
  Object.entries(WIDGET_MARKUP).forEach(([id, markup]) => {
    if (!document.getElementById(id)) document.body.insertAdjacentHTML('beforeend', markup);
  });
}

// ── SCROLL TO TOP ──
function initScrollToTop() {
  const button = document.getElementById('scrollToTop');
  if (!button) return;
  const THRESHOLD = 300;
  function update() {
    button.classList.toggle('visible', window.scrollY > THRESHOLD);
  }
  window.addEventListener('scroll', update, { passive: true });
  button.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  update();
}

// ── CHAT WIDGET ──
// The chat API rejects the whole request if any message is empty or longer than this
const MAX_MESSAGE_LENGTH = 2000;
// Past messages sent for context. Even, so the window always starts with a user message
const HISTORY_WINDOW = 8;

class ChatWidget {
  constructor() {
    this.trigger = document.getElementById('chatTrigger');
    this.modal = document.getElementById('chatModal');
    this.backdrop = document.getElementById('chatBackdrop');
    this.closeBtn = document.getElementById('chatClose');
    this.form = document.getElementById('chatForm');
    this.input = document.getElementById('chatInput');
    this.messagesContainer = document.getElementById('chatMessages');
    this.sendBtn = document.getElementById('chatSend');
    
    this.messages = []; // Completed exchanges only
    this.isStreaming = false;
    this.abortController = null;
    this.endpoint = 'https://portfolio-site-patrick-chat-api.vercel.app/api/chat';
    
    this.init();
  }

  init() {
    this.trigger?.addEventListener('click', () => this.open());
    this.closeBtn?.addEventListener('click', () => this.close());
    this.backdrop?.addEventListener('click', () => this.close());
    this.form?.addEventListener('submit', (e) => this.handleSubmit(e));
    
    // Close on Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.modal?.classList.contains('open')) this.close();
    });
  }

  open() {
    this.modal?.classList.add('open');
    this.trigger?.setAttribute('aria-expanded', 'true');
    this.input?.focus();
    document.body.style.overflow = 'hidden';
  }

  close() {
    this.modal?.classList.remove('open');
    this.trigger?.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    if (this.isStreaming) this.cancelStream();
  }

  handleSubmit(e) {
    e.preventDefault();
    const text = this.input.value.trim();
    if (!text || this.isStreaming) return;
    
    this.addMessage('user', text);
    this.input.value = '';
    this.sendToAPI(text);
  }

  addMessage(role, content) {
    const div = document.createElement('div');
    div.className = `message ${role}`;
    div.innerHTML = `
      <div class="message-avatar">${role === 'assistant' ? 'P' : '👤'}</div>
      <div class="message-bubble">${this.escapeHtml(content)}</div>
    `;
    this.messagesContainer.appendChild(div);
    this.scrollToBottom();
    return div.querySelector('.message-bubble');
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  scrollToBottom() {
    this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
  }

  async sendToAPI(userMessage) {
    this.isStreaming = true;
    this.sendBtn.disabled = true;
    this.input.disabled = true;
    
    const bubble = this.addMessage('assistant', '');
    let fullContent = '';
    
    const question = { role: 'user', content: userMessage };
    const controller = new AbortController();
    this.abortController = controller;
    
    const readLine = (line) => {
      if (!line.startsWith('data: ')) return;
      const data = line.slice(6);
      if (data === '[DONE]') return;
      try {
        const parsed = JSON.parse(data);
        if (parsed.content) {
          fullContent += parsed.content;
          bubble.textContent = fullContent;
          this.scrollToBottom();
        }
      } catch {}
    };
    
    try {
      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          messages: [...this.messages.slice(-HISTORY_WINDOW), question],
          stream: true 
        }),
        signal: controller.signal,
      });

      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = ''; // A line can be split across network chunks
      
      while (true) {
        const { done, value } = await reader.read();
        controller.signal.throwIfAborted();
        
        buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = done ? '' : lines.pop();
        lines.forEach(readLine);
        
        if (done) break;
      }
      
      if (fullContent.trim()) {
        // Trim long replies for history, without leaving half an emoji at the end
        const content = fullContent.slice(0, MAX_MESSAGE_LENGTH).replace(/[\uD800-\uDBFF]$/, '');
        this.messages.push(question, { role: 'assistant', content });
      } else {
        bubble.textContent = "Sorry, I didn't get an answer that time. Please try asking again.";
        this.scrollToBottom();
      }
      
    } catch (err) {
      if (controller.signal.aborted) {
        if (!fullContent.trim()) bubble.closest('.message').remove();
      } else {
        console.error('Chat error:', err);
        bubble.textContent = 'Sorry, something went wrong. Please try again.';
        this.scrollToBottom();
      }
    } finally {
      // A cancelled request must not reset the state of a newer one
      if (this.abortController === controller) {
        this.abortController = null;
        this.isStreaming = false;
        this.sendBtn.disabled = false;
        this.input.disabled = false;
        this.input.focus();
      }
    }
  }

  cancelStream() {
    this.abortController?.abort();
    this.abortController = null;
    this.isStreaming = false;
    this.sendBtn.disabled = false;
    this.input.disabled = false;
  }
}

// Initialize
function initWidgets() {
  createWidgets();
  initScrollToTop();
  new ChatWidget();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initWidgets);
} else {
  initWidgets();
}

// Export for testing
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ChatWidget, createWidgets, initScrollToTop };
}
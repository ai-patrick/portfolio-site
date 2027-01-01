import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as script from '../script.js';

const { ChatWidget, createWidgets, initScrollToTop } = script as any;

const byId = (id: string) => document.getElementById(id) as any;
const encode = (text: string) => new TextEncoder().encode(text);
const event = (content: string) => `data: ${JSON.stringify({ content })}\n\n`;
const DONE = 'data: [DONE]\n\n';

// A streamed reply, one network chunk per item. With `hang` it stays open until aborted, like a slow model.
function reply(chunks: (string | Uint8Array)[], { hang = false } = {}) {
  return (_url: string, { signal }: any) => Promise.resolve({
    ok: true,
    status: 200,
    body: new ReadableStream({
      start(controller) {
        chunks.forEach(chunk => controller.enqueue(typeof chunk === 'string' ? encode(chunk) : chunk));
        if (!hang) return controller.close();
        signal.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')));
      },
    }),
  });
}

// The same limits as ChatRequestSchema in patrick-chat-api/api/chat.js
function isAccepted(messages: any[]) {
  return messages.length >= 1 && messages.length <= 20 && messages.every(({ role, content }) =>
    ['user', 'assistant'].includes(role) && content.length >= 1 && content.length <= 2000);
}

// Answers requests in order, rejecting invalid ones with a 400 as the API does
function mockAPI(...replies: any[]) {
  (fetch as any).mockReset().mockImplementation((url: string, options: any) => {
    const next = replies.shift();
    if (!isAccepted(JSON.parse(options.body).messages)) return Promise.resolve({ ok: false, status: 400 });
    return next(url, options);
  });
}

const sentMessages = (call: number) => JSON.parse((fetch as any).mock.calls[call][1].body).messages;
const bubbles = () => [...document.querySelectorAll('.message.assistant .message-bubble')].map(b => b.textContent!.trim());
const lastBubble = () => bubbles().at(-1);

function send(text: string) {
  byId('chatInput').value = text;
  byId('chatForm').dispatchEvent(new Event('submit', { cancelable: true }));
}
const settled = () => vi.waitFor(() => expect(byId('chatInput').disabled).toBe(false));
const flush = () => new Promise(resolve => setTimeout(resolve, 20));

async function ask(text: string) {
  send(text);
  await settled();
}

describe('Chat Widget DOM Structure', () => {
  beforeEach(() => {
    createWidgets();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Modal Structure', () => {
    it('has chat trigger button', () => {
      const trigger = document.getElementById('chatTrigger');
      expect(trigger).toBeTruthy();
      expect(trigger?.classList.contains('chat-widget')).toBe(true);
      expect(trigger?.getAttribute('aria-label')).toBe('Chat with Partrick');
    });

    it('has modal with correct ARIA attributes', () => {
      const modal = document.getElementById('chatModal');
      expect(modal).toBeTruthy();
      expect(modal?.getAttribute('role')).toBe('dialog');
      expect(modal?.getAttribute('aria-modal')).toBe('true');
      expect(modal?.getAttribute('aria-label')).toBe('Chat with Partrick');
    });

    it('has modal backdrop', () => {
      const backdrop = document.getElementById('chatBackdrop');
      expect(backdrop).toBeTruthy();
      expect(backdrop?.classList.contains('chat-modal-backdrop')).toBe(true);
    });

    it('has modal content with header', () => {
      const content = document.querySelector('.chat-modal-content');
      expect(content).toBeTruthy();
      
      const header = content?.querySelector('.chat-header');
      expect(header).toBeTruthy();
      
      const avatar = header?.querySelector('.chat-avatar');
      expect(avatar).toBeTruthy();
      expect(avatar?.textContent).toBe('P');
      
      const title = header?.querySelector('.chat-title h3');
      expect(title?.textContent).toBe('Partrick Kilonzo Mbithi');
      
      const closeBtn = header?.querySelector('.chat-close');
      expect(closeBtn).toBeTruthy();
      expect(closeBtn?.textContent).toBe('×');
    });

    it('has messages container with ARIA attributes', () => {
      const messages = document.getElementById('chatMessages');
      expect(messages).toBeTruthy();
      expect(messages?.getAttribute('role')).toBe('log');
      expect(messages?.getAttribute('aria-live')).toBe('polite');
      
      // Initial message should exist in DOM
      const initialMsg = messages?.querySelector('.message.assistant');
      expect(initialMsg).toBeTruthy();
      expect(initialMsg?.textContent).toContain("Hi! I'm Partrick's AI assistant");
    });

    it('has input form with correct attributes', () => {
      const form = document.getElementById('chatForm');
      expect(form).toBeTruthy();
      
      const input = document.getElementById('chatInput');
      expect(input).toBeTruthy();
      expect(input?.getAttribute('placeholder')).toBe('Ask about Partrick...');
      expect(input?.getAttribute('maxlength')).toBe('500');
      expect(input?.hasAttribute('required')).toBe(true);
      
      const sendBtn = document.getElementById('chatSend');
      expect(sendBtn).toBeTruthy();
    });
  });

  describe('Input Validation', () => {
    it('limits message to 500 characters', () => {
      const input = document.getElementById('chatInput') as HTMLInputElement;
      input.value = 'x'.repeat(501);
      expect(input.validity.valid).toBe(false);
    });

    it('accepts 500 characters', () => {
      const input = document.getElementById('chatInput') as HTMLInputElement;
      input.value = 'x'.repeat(500);
      expect(input.validity.valid).toBe(true);
    });
  });

  describe('Chat Trigger Uniqueness', () => {
    it('has exactly one chat trigger button with correct ID', () => {
      const triggers = document.querySelectorAll('.chat-widget');
      expect(triggers.length).toBe(1);
      expect(triggers[0].id).toBe('chatTrigger');
      expect(triggers[0].textContent).toContain('Chat with Partrick');
    });
  });
});

describe('Widget creation', () => {
  const ids = ['chatModal', 'chatTrigger', 'scrollToTop'];

  it('adds each widget once however often it runs', () => {
    createWidgets();
    createWidgets();
    ids.forEach(id => expect(document.querySelectorAll(`#${id}`).length).toBe(1));
  });

  it('keeps a widget already in the page and adds the missing ones', () => {
    document.body.innerHTML = '<button id="chatTrigger" class="chat-widget">Existing</button>';
    createWidgets();
    ids.forEach(id => expect(document.querySelectorAll(`#${id}`).length).toBe(1));
    expect(byId('chatTrigger').textContent).toBe('Existing');
  });

  it('sets up a page from the script alone once it has loaded', async () => {
    vi.resetModules();
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading' as any);
    // @ts-ignore: the query loads a fresh copy of the script
    await import('../script.js?loading');
    readyState.mockRestore();
    expect(byId('chatTrigger')).toBeNull();

    document.dispatchEvent(new Event('DOMContentLoaded'));
    ids.forEach(id => expect(document.querySelectorAll(`#${id}`).length).toBe(1));
    byId('chatTrigger').click();
    expect(byId('chatModal').classList.contains('open')).toBe(true);
    byId('chatClose').click();
    expect(byId('chatModal').classList.contains('open')).toBe(false);
  });
});

describe('Scroll to top', () => {
  afterEach(() => {
    (window as any).scrollY = 0;
    vi.restoreAllMocks();
  });

  it('shows the button past 300px and scrolls up on click', () => {
    createWidgets();
    initScrollToTop();
    const button = byId('scrollToTop');
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    expect(button.classList.contains('visible')).toBe(false);

    (window as any).scrollY = 301;
    window.dispatchEvent(new Event('scroll'));
    expect(button.classList.contains('visible')).toBe(true);

    button.click();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });

    (window as any).scrollY = 300;
    window.dispatchEvent(new Event('scroll'));
    expect(button.classList.contains('visible')).toBe(false);
  });
});

describe('Chat replies', () => {
  let widget: any;

  beforeEach(() => {
    createWidgets();
    widget = new ChatWidget();
    widget.open();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Reading the stream', () => {
    it('keeps text when a line is split across chunks', async () => {
      const line = event('world');
      mockAPI(reply([event('Hello ') + line.slice(0, 14), line.slice(14) + DONE]));
      await ask('Hi');
      expect(lastBubble()).toBe('Hello world');
    });

    it('keeps a multi-byte character split across chunks', async () => {
      const bytes = encode(event('Habari 👋 karibu') + DONE);
      const middle = bytes.indexOf(0xf0) + 2;
      mockAPI(reply([bytes.slice(0, middle), bytes.slice(middle)]));
      await ask('Hi');
      expect(lastBubble()).toBe('Habari 👋 karibu');
    });

    it('reads a reply that arrives one byte at a time with CRLF line endings', async () => {
      const bytes = encode((event('Habari 👋 ') + event('karibu') + DONE).replaceAll('\n', '\r\n'));
      mockAPI(reply([...bytes].map(byte => Uint8Array.of(byte))));
      await ask('Hi');
      expect(lastBubble()).toBe('Habari 👋 karibu');
    });

    it('reads a last line that has no newline, even when split', async () => {
      const line = event('end').trimEnd();
      mockAPI(reply([event('The ') + line.slice(0, 10), line.slice(10)]));
      await ask('Hi');
      expect(lastBubble()).toBe('The end');
    });
  });

  describe('Conversation history', () => {
    const question = (content: string) => ({ role: 'user', content });
    const answer = (content: string) => ({ role: 'assistant', content });

    it('sends completed exchanges as context', async () => {
      mockAPI(reply([event('One'), DONE]), reply([event('Two'), DONE]));
      await ask('First');
      await ask('Second');
      expect(sentMessages(1)).toEqual([question('First'), answer('One'), question('Second')]);
    });

    it('works after a reply is cancelled before any text', async () => {
      mockAPI(reply([], { hang: true }), reply([event('Works'), DONE]));
      send('Cancelled');
      await flush();
      widget.close();
      await flush();

      await ask('Again');
      expect(lastBubble()).toBe('Works');
      expect(sentMessages(1)).toEqual([question('Again')]);
      expect(bubbles()).not.toContain('');
    });

    it('works after a reply is cancelled partway, leaving it out of history', async () => {
      mockAPI(reply([event('Partial')], { hang: true }), reply([event('Works'), DONE]));
      send('Cancelled');
      await vi.waitFor(() => expect(lastBubble()).toBe('Partial'));
      widget.close();
      await flush();

      await ask('Again');
      expect(sentMessages(1)).toEqual([question('Again')]);
      expect(lastBubble()).toBe('Works');
    });

    it('works after an empty reply, which shows a message', async () => {
      mockAPI(reply([DONE]), reply([event('Works'), DONE]));
      await ask('Empty');
      await ask('Again');
      expect(lastBubble()).toBe('Works');
      expect(sentMessages(1)).toEqual([question('Again')]);
      expect(bubbles().at(-2)).toContain('Please try asking again');
    });

    it('leaves a failed request out of history', async () => {
      mockAPI(
        () => Promise.resolve({ ok: false, status: 500 }),
        () => Promise.reject(new TypeError('Failed to fetch')),
        reply([event('Works'), DONE]),
      );
      await ask('Server error');
      expect(lastBubble()).toContain('something went wrong');
      await ask('Network error');
      expect(lastBubble()).toContain('something went wrong');

      await ask('Again');
      expect(sentMessages(2)).toEqual([question('Again')]);
      expect(lastBubble()).toBe('Works');
    });

    it('works after a reply longer than the API accepts back', async () => {
      const long = 'x'.repeat(1999) + '👋 and more';
      mockAPI(reply([event(long), DONE]), reply([event('Works'), DONE]));
      await ask('Long');
      expect(lastBubble()).toBe(long);

      await ask('Again');
      expect(lastBubble()).toBe('Works');
      expect(sentMessages(1)[1].content).toBe('x'.repeat(1999));
    });

    it('sends at most 10 messages, starting with a question', async () => {
      mockAPI(...Array.from({ length: 8 }, (_, i) => reply([event(`A${i}`), DONE])));
      for (let i = 0; i < 8; i++) await ask(`Q${i}`);
      const messages = sentMessages(7);
      expect(messages.length).toBeLessThanOrEqual(10);
      expect(messages[0]).toEqual(question('Q3'));
      expect(messages.at(-1)).toEqual(question('Q7'));
    });

    it('does not let a cancelled request reset a newer one', async () => {
      mockAPI(reply([], { hang: true }), reply([event('Newer')], { hang: true }));
      send('Older');
      await flush();
      widget.close();
      widget.open();
      send('Newer question');
      await vi.waitFor(() => expect(lastBubble()).toBe('Newer'));
      await flush();

      expect(widget.isStreaming).toBe(true);
      expect(byId('chatInput').disabled).toBe(true);
      expect(byId('chatSend').disabled).toBe(true);
      widget.close();
      await flush();
    });
  });
});

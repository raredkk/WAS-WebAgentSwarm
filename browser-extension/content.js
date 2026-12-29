(() => {
  if (globalThis.__WEB_AGENT_SWARM_CONTENT__) return;
  globalThis.__WEB_AGENT_SWARM_CONTENT__ = true;

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  function visible(element) {
    if (!element) return false;
    const style = getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden'
      && element.getClientRects().length > 0;
  }

  function inConversation(node) {
    return Boolean(node.closest(
      '[data-message-author-role], [data-message-id], main article, ' +
      '[data-testid^="conversation-turn"], .bg-user-message, ' +
      'div.group.flex.min-w-0.flex-col'
    ));
  }

  function composerCandidates() {
    const candidates = Array.from(document.querySelectorAll(
      '#prompt-textarea, div[contenteditable="true"][role="textbox"], textarea'
    )).filter(node => visible(node));
    const outsideConversation = candidates.filter(node => !inConversation(node));
    // Keep a bottom-most fallback for ChatGPT layouts whose message wrapper
    // classes change between releases.
    const pool = outsideConversation.length ? outsideConversation : candidates;
    return pool.sort((left, right) =>
      right.getBoundingClientRect().top - left.getBoundingClientRect().top
    );
  }

  function composer() {
    const candidates = composerCandidates();
    return candidates.find(node => node.id === 'prompt-textarea') || candidates[0] || null;
  }

  function sendButton() {
    const candidates = Array.from(document.querySelectorAll(
      '[data-testid="send-button"], button[aria-label], button[title], button'
    ));
    const label = button => [
      button.getAttribute('aria-label'),
      button.getAttribute('title'),
      button.innerText,
      button.textContent
    ].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().toLowerCase();
    const isSend = button => {
      const normalized = label(button);
      return /\b(send|envoyer)\b|发送|送信|보내기/.test(normalized);
    };
    const matches = candidates.filter(isSend).filter(visible);
    return matches.find(button => !button.disabled && button.getAttribute('aria-disabled') !== 'true')
      || matches[0]
      || null;
  }

  function sendButtonDisabled(button) {
    return !button || Boolean(button.disabled) || button.getAttribute('aria-disabled') === 'true';
  }

  function generating() {
    return Boolean(
      document.querySelector('[data-testid="stop-button"]') ||
      document.querySelector('button[aria-label*="Stop generating"]') ||
      document.querySelector('button[aria-label*="停止生成"]')
    );
  }

  function boundedText(value, limit = 12000) {
    const text = String(value || '').replace(/\u00a0/g, ' ').trim();
    return text.length <= limit ? text : text.slice(0, limit) + '\n...[truncated]';
  }

  function snapshot(tail = 6) {
    const n = Math.max(1, Math.min(Number(tail) || 6, 20));
    const messageSelectors = [
      '[data-message-author-role]',
      '[data-testid^="conversation-turn"]',
      'main article',
      '[data-message-id]',
      '.bg-user-message',
      'div.group.flex.min-w-0.flex-col'
    ];
    const messageCandidateCounts = Object.fromEntries(messageSelectors.map(selector => [
      selector,
      document.querySelectorAll(selector).length
    ]));
    const messages = Array.from(document.querySelectorAll(
      '[data-message-author-role], .bg-user-message, div.group.flex.min-w-0.flex-col'
    ))
      .map(node => {
        const explicitRole = node.getAttribute('data-message-author-role');
        const isUser = explicitRole === 'user' || node.matches('.bg-user-message');
        const isAssistant = explicitRole === 'assistant' || (
          node.matches('div.group.flex.min-w-0.flex-col') && !node.querySelector('.bg-user-message')
        );
        if (!isUser && !isAssistant) return null;
        return {
          role: isUser ? 'user' : 'assistant',
          messageId:
            node.getAttribute('data-message-id') ||
            node.closest('[data-message-id]')?.getAttribute('data-message-id') ||
            '',
          text: boundedText(node.innerText || node.textContent || '')
        };
      })
      .filter(Boolean)
      .filter((item, index, list) => list.findIndex(other =>
        other.role === item.role && other.text === item.text
      ) === index)
      .map((item, index) => ({ ...item, index }));

    const last = messages[messages.length - 1] || null;
    const lastUser = [...messages].reverse().find(item => item.role === 'user') || null;
    const lastAssistant = [...messages].reverse().find(item => item.role === 'assistant') || null;
    const busy = generating();
    const visibleText = String(document.body?.innerText || '');
    const connectionInterrupted = (
      visibleText.includes('连接已中断') ||
      visibleText.includes('正在等待完整回复') ||
      visibleText.includes('Connection interrupted') ||
      visibleText.includes('waiting for a complete response')
    );
    const retryActionPresent = Array.from(document.querySelectorAll('button')).some(button => {
      const label = String(
        button.innerText || button.textContent || button.getAttribute('aria-label') || ''
      ).trim().toLowerCase();
      return label === '重试' || label === 'retry' || label.includes('retry');
    });
    const requestFailed = Boolean(
      !busy && retryActionPresent && (
        visibleText.includes('消息发送超时') ||
        visibleText.includes('请重试') ||
        visibleText.includes('Message send timed out') ||
        visibleText.includes('Please retry')
      )
    );
    const conversationLimitReached = (
      visibleText.includes('你已达到此对话的长度上限') ||
      visibleText.includes('达到此对话的长度上限') ||
      visibleText.includes('开始新聊天以继续对话') ||
      visibleText.includes("You've reached the maximum length for this conversation") ||
      visibleText.includes('You have reached the maximum length for this conversation') ||
      visibleText.includes('start a new chat to continue')
    );

    return {
      title: document.title,
      url: location.href,
      uiState: conversationLimitReached
        ? 'conversation_limit'
        : (busy ? 'generating' : 'idle'),
      generating: busy,
      connectionInterrupted,
      requestFailed,
      retryActionPresent,
      conversationLimitReached,
      stuckGenerating: Boolean(busy && connectionInterrupted),
      composerPresent: Boolean(composer()),
      composerTextLength: String(composer()?.value || composer()?.innerText || '').trim().length,
      sendButtonEnabled: !sendButtonDisabled(sendButton()),
      messageCount: messages.length,
      messageCandidateCounts,
      lastRole: last?.role || null,
      lastUserText: lastUser?.text || '',
      lastAssistantText: lastAssistant?.text || '',
      messages: messages.slice(-n)
    };
  }

  function composerText(target) {
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
      return String(target.value || '');
    }
    return String(target.innerText || target.textContent || '');
  }

  async function insertIntoEditable(target, text) {
    // ChatGPT's composer is a ProseMirror contenteditable. Direct DOM
    // mutations bypass its editor state, so React never enables the send
    // button. Layer trusted-ish edit commands instead and verify the text
    // actually landed before reporting success.
    target.focus();
    document.execCommand('selectAll', false, null);
    document.execCommand('delete', false, null);

    if (document.execCommand('insertText', false, text) && composerText(target).trim()) {
      return true;
    }
    try {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      const paste = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt
      });
      target.dispatchEvent(paste);
      await sleep(150);
      if (composerText(target).trim()) return true;
    } catch (error) {
      // fall through to the legacy direct mutation
    }
    target.replaceChildren();
    const p = document.createElement('p');
    p.textContent = text;
    target.appendChild(p);
    target.dispatchEvent(new InputEvent('input', {
      bubbles: true,
      inputType: 'insertText',
      data: text
    }));
    await sleep(100);
    return Boolean(composerText(target).trim());
  }

  async function setText(target, text) {
    target.focus();
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
      const proto = target instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      descriptor?.set?.call(target, text);
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return insertIntoEditable(target, text);
  }

  function clearText(target) {
    target.focus();
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
      const proto = target instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      descriptor?.set?.call(target, '');
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    let cleared = false;
    try {
      document.execCommand('selectAll', false, null);
      cleared = document.execCommand('delete', false, null);
    } catch (_error) {
      cleared = false;
    }
    if (!cleared) target.replaceChildren();
    target.dispatchEvent(new InputEvent('input', {
      bubbles: true,
      inputType: 'deleteContentBackward',
      data: null
    }));
  }

  async function sendMessage(text) {
    if (generating()) {
      return { ok: false, error: 'Target tab is generating.' };
    }

    let target = composer();
    for (let i = 0; i < 20 && !target; i += 1) {
      await sleep(250);
      target = composer();
    }
    if (!target) return { ok: false, error: 'Composer not found.' };

    await setText(target, text);
    await sleep(250);
    if (!composerText(target).trim()) {
      return { ok: false, error: 'Text insertion into the composer failed.' };
    }

    let button = sendButton();
    for (let i = 0; i < 20 && sendButtonDisabled(button); i += 1) {
      await sleep(250);
      button = sendButton();
    }
    if (sendButtonDisabled(button)) {
      clearText(target);
      return { ok: false, error: 'Send button not found or not enabled.' };
    }

    button.click();
    return { ok: true };
  }

  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message?.type === 'inspect-chatgpt') {
      try {
        respond({ ok: true, snapshot: snapshot(message.tail) });
      } catch (error) {
        respond({ ok: false, error: String(error) });
      }
      return;
    }

    if (message?.type === 'send-chatgpt-message') {
      sendMessage(String(message.text || ''))
        .then(respond)
        .catch(error => respond({ ok: false, error: String(error) }));
      return true;
    }
  });
})();

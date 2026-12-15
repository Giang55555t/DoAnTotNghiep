(() => {
  type ActionType = 'click' | 'fill' | 'navigate';
  type Strategy = 'testid' | 'role' | 'label' | 'id' | 'css';
  interface Candidate { strategy: Strategy; value: string; roleName?: string; matchCount: number; }
  interface ActionEvent {
    eventId: string; sessionId: string; seq: number; ts: number;
    type: ActionType; url: string; candidates: Candidate[];
    value?: string; isMasked?: boolean; paramKey?: string;
  }
  interface ErrorRecord {
    errorId: string; sessionId: string; seq: number; ts: number;
    kind: 'js_error'; url: string; message: string; relatedEventId?: string;
  }

  let seq = 0;
  let lastEventId: string | undefined;
  const sessionId = 'sess-' + Date.now();
  const session = {
    sessionId, startUrl: window.location.href, startedAt: Date.now(),
    events: [] as ActionEvent[], errors: [] as ErrorRecord[]
  };

  // In toàn bộ JSON phiên ra console để demo trực tiếp
  const printSession = (tag: string): void => {
    console.log(`[RecorderSDK] ${tag}\n` + JSON.stringify(session, null, 2));
  };

  // Trích xuất ứng viên locator theo thứ tự ưu tiên: testid -> role -> label -> id -> css
  const getCandidates = (el: Element): Candidate[] => {
    const list: Candidate[] = [];
    const testId = el.getAttribute('data-testid');
    if (testId) {
      list.push({ strategy: 'testid', value: testId, matchCount: document.querySelectorAll(`[data-testid="${CSS.escape(testId)}"]`).length });
    }
    const role = el.getAttribute('role') || (el.tagName === 'BUTTON' ? 'button' : '');
    const roleName = (el.textContent || '').trim();
    if (role && roleName) {
      list.push({ strategy: 'role', value: role, roleName, matchCount: 1 });
    }
    if (el.id) {
      const labelEl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (labelEl?.textContent) list.push({ strategy: 'label', value: labelEl.textContent.trim(), matchCount: 1 });
      list.push({ strategy: 'id', value: el.id, matchCount: document.querySelectorAll(`#${CSS.escape(el.id)}`).length });
    }
    const tag = el.tagName.toLowerCase();
    list.push({ strategy: 'css', value: tag, matchCount: document.querySelectorAll(tag).length });
    return list;
  };

  const pushEvent = (ev: Omit<ActionEvent, 'eventId' | 'sessionId' | 'seq' | 'ts'>): void => {
    seq += 1;
    const eventId = `ev-${seq}`;
    lastEventId = eventId;
    session.events.push({ eventId, sessionId, seq, ts: Date.now(), ...ev });
    printSession(`ghi nhận ${ev.type}`);
  };

  // 1. Ghi nhận thao tác click
  document.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target.closest('button, a, input') || e.target : null;
    if (target) pushEvent({ type: 'click', url: window.location.pathname, candidates: getCandidates(target) });
  }, true);

  // 2. Ghi nhận nhập liệu (fill) và che trường mật khẩu
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement)) return;
    const isPassword = el.type.toLowerCase() === 'password' || /pass|mat_khau/i.test(el.id + el.name);
    if (isPassword) {
      pushEvent({ type: 'fill', url: window.location.pathname, isMasked: true, paramKey: 'PASSWORD', candidates: getCandidates(el) });
      return;
    }
    pushEvent({ type: 'fill', url: window.location.pathname, value: el.value, candidates: getCandidates(el) });
  }, true);

  // 3. Ghi nhận điều hướng SPA (pushState và popstate)
  const origPushState = window.history.pushState.bind(window.history);
  window.history.pushState = (...args) => {
    origPushState(...args);
    pushEvent({ type: 'navigate', url: window.location.pathname, candidates: [] });
  };
  window.addEventListener('popstate', () => pushEvent({ type: 'navigate', url: window.location.pathname, candidates: [] }));

  // 4. Ghi nhận lỗi JavaScript chưa bắt và gắn vào sự kiện gần nhất
  window.addEventListener('error', (err) => {
    seq += 1;
    session.errors.push({
      errorId: `err-${seq}`, sessionId, seq, ts: Date.now(),
      kind: 'js_error', url: window.location.pathname,
      message: err.message || 'Lỗi JavaScript không xác định',
      ...(lastEventId ? { relatedEventId: lastEventId } : {})
    });
    printSession('ghi nhận js_error');
  });

  // Cho phép gọi __getSessionJson() trong console để xem lại JSON phiên
  (window as unknown as { __getSessionJson: () => string }).__getSessionJson = () => JSON.stringify(session, null, 2);
})();

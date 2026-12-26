import React, {useState, useEffect, useRef} from 'react';
import {createRoot} from 'react-dom/client';

const date = time => new Date(time).toLocaleString('vi-VN');
const action = {navigate:'Đi tới', click:'Nhấn', fill:'Nhập', press:'Bấm phím', check:'Đánh dấu', select:'Chọn', unsupported:'Chưa hỗ trợ'};
const checkLabels = {
  SALE10:'Giảm giá SALE10', SAVE20:'Giảm giá SAVE20', coupon_verified:'Áp dụng mã giảm giá',
  order_created:'Tạo đơn hàng', order_total:'Tổng tiền đơn hàng'
};
const vnd = value => Number.isInteger(value) ? value.toLocaleString('vi-VN') + ' ₫' : 'Không có dữ liệu';

function BusinessChecks({checks}) {
  if (!checks?.length) return null;
  return <ul className="business-checks" aria-label="Kiểm tra nghiệp vụ">
    {checks.map((check, index) => <li key={index} className={check.passed ? 'passed' : 'failed'}>
      <b>{check.passed ? 'Đạt' : 'Không đạt'}</b> · {checkLabels[check.name]}
      {check.step && <span> · Bước {check.step}</span>}
      {check.expected != null && <div>Dự kiến {vnd(check.expected)} · Thực tế {vnd(check.actual)}</div>}
    </li>)}
  </ul>;
}

async function call(path, method = 'GET', body, headers) {
  const response = await fetch(path, {method, headers:{...(body && {'Content-Type':'application/json'}), ...headers},
    ...(body && {body:JSON.stringify(body)})});
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  if (response.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('signed-out'));
  throw Error(data.error || 'Không thể tải dữ liệu. Hãy thử lại.');
}
const get = (path, ...rest) => call('/sessions' + path, ...rest);
const roles = {developer:'Lập trình viên', tester:'Kiểm thử viên', admin:'Quản trị viên'};

function SpecEditor({id, code, saved, can, onSaved}) {
  const [text, setText] = useState(code ?? '');
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const original = useRef(code ?? '');
  const dirty = text !== original.current;
  useEffect(() => {
    // Choosing the main error regenerates the code. Never replace text being edited.
    if (version !== 0 || editing || dirty) return;
    original.current = code ?? '';
    setText(code ?? '');
  }, [code]);
  async function open(next) {
    if (dirty && !confirm('Bỏ các thay đổi chưa lưu?')) return;
    setError('');
    try {
      const value = next ? (await get('/' + id + '/specs/' + next)).code : code ?? '';
      original.current = value;
      setText(value);
      setVersion(next);
      setEditing(false);
    } catch (e) { setError(e.message); }
  }
  async function save() {
    setBusy(true);
    setError('');
    try {
      const result = await get('/' + id + '/specs', 'POST', {code:text, base:saved[0]?.version ?? 0});
      original.current = text;
      setVersion(result.version);
      setEditing(false);
      onSaved(result);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <section><div className="row"><h3>Playwright</h3>
    {saved.length > 0 && <label>Phiên bản <select value={version} disabled={busy} onChange={e => open(Number(e.target.value))}>
      <option value={0}>Bản sinh tự động</option>
      {saved.map(s => <option key={s.version} value={s.version}>Bản {s.version} · {s.by} · {date(s.at)}</option>)}
    </select></label>}
    {text && <a download={id + '.spec.ts'} href={'data:text/plain;charset=utf-8,' + encodeURIComponent(text)}>Tải .spec.ts</a>}
    {can('edit') && !editing && <button className="light" onClick={() => setEditing(true)}>Sửa mã</button>}
    {editing && <button disabled={busy || !dirty || !text.trim()} onClick={save}>Lưu bản mới</button>}
    {editing && <button className="light" disabled={busy} onClick={() => { setText(original.current); setEditing(false); }}>Hủy</button>}
  </div>
  {error && <p role="alert">{error}</p>}
  {editing ? <>
    <p className="hint">Bản đã sửa chỉ được lưu để tải về và chạy trên máy của bạn. Hai nút chạy lại phía trên luôn dùng các bước đã ghi. Không ghi mật khẩu thật vào mã.</p>
    <textarea aria-label="Mã Playwright" spellCheck={false} value={text} disabled={busy} onChange={e => setText(e.target.value)}/>
  </> : text ? <pre>{text}</pre> : <p>Không thể sinh mã. Kiểm tra URL, tham số và môi trường chạy lại của dự án.</p>}
  </section>;
}

function Details({id, can, onDeleted}) {
  const [data, setData] = useState(null);
  const fields = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { get('/' + id).then(setData).catch(e => setError(e.message)); }, [id]);
  async function run(mode) {
    const inputs = Array.from(fields.current?.querySelectorAll('input') ?? []);
    if (inputs.some(input => !input.reportValidity())) return;
    const params = Object.fromEntries(inputs.map(input => [input.name, input.value]));
    for (const input of inputs) input.value = '';
    setBusy(true);
    setError('');
    try {
      const result = await get('/' + id + '/' + mode, 'POST', {params}, {'X-Replay':'1'});
      setData(old => ({...old, runs:[result, ...old.runs]}));
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!confirm('Xóa vĩnh viễn phiên này cùng lịch sử chạy và các bản mã đã lưu?')) return;
    try {
      await get('/' + id, 'DELETE');
      onDeleted();
    } catch (e) { setError(e.message); }
  }
  if (!data) return <p>{error || 'Đang tải…'}</p>;
  const {ir, code, runs, specs, primary} = data;
  const field = key => {
    const locator = ir.steps.find(step => step.paramKey === key)?.locator;
    return locator && (locator.roleName || locator.value);
  };
  async function choose(index) {
    setError('');
    try {
      await get('/' + id + '/primary', 'POST', {index});
      setData(await get('/' + id));
    } catch (e) { setError(e.message); }
  }
  return <article>
    <small>PHIÊN BẢN {ir.appVersion}</small>
    <h2>{ir.startUrl}</h2>
    {ir.requiredParams.length > 0 && <fieldset ref={fields} disabled={busy}>
      <legend>Dữ liệu thử cho lần chạy này</legend>
      <p>Chỉ nhập dữ liệu giả lập. Các ô sẽ được xóa khi bạn bắt đầu chạy.</p>
      <div className="row">{ir.requiredParams.map(key =>
        <label key={key}>{key}{field(key) && <small> · {field(key)}</small>}
          <input name={key} type={/^(PASSWORD|OTP|CARD|SECRET|SENSITIVE)/.test(key) ? 'password' : 'text'} required maxLength={4096} autoComplete="off"/>
        </label>)}</div>
    </fieldset>}
    <div className="row">
      <button disabled={busy} onClick={() => run('reproduce')}>Tái hiện lỗi</button>
      {can('regression') && <button disabled={busy} className="light" onClick={() => run('regression')}>Kiểm tra bản sửa</button>}
      {busy && <span role="status">Đang chạy Chromium…</span>}
      {can('admin') && <button disabled={busy} className="danger" onClick={remove}>Xóa phiên</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {runs.length > 0 && <section><h3>Lịch sử chạy</h3>{runs.map(r =>
      <div key={r.at} className="item"><time>{date(r.at)}</time>
      <b>{r.mode === 'regression' ? 'Bản sửa' : 'Bản lỗi'}</b>{r.by && r.by !== 'local' && <span>{r.by}</span>}
      <strong>{r.regressionStatus || r.reproductionStatus}</strong>
      <span>{r.summary === 'no_error_observed' ? 'Không ghi nhận lỗi nào.' : r.summary}</span>
      {r.evidence && <details>
        <summary>{r.durationMs} ms · {r.evidence.steps.length} bước · {r.evidence.errors.length} lỗi
          {r.evidence.checks?.length > 0 && <> · {r.evidence.checks.filter(c => c.passed).length}/{r.evidence.checks.length} kiểm tra nghiệp vụ đạt</>}
        </summary>
        <BusinessChecks checks={r.evidence.checks}/>
        <ol>{r.evidence.steps.map(step => <li key={step.order}>
          {action[step.type]} · {step.skipped ? 'Bỏ qua, chưa hỗ trợ' : step.completed ? 'Hoàn tất' : 'Gián đoạn'} · {step.durationMs} ms
        </li>)}</ol>
        {r.evidence.errors.map((e,i) => <div key={i}>{e.kind} {e.httpStatus}{e.message && ' · ' + e.message}</div>)}
        <a download={'run-'+r.at+'.json'} href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify({
          at:r.at, mode:r.mode, durationMs:r.durationMs, status:r.regressionStatus || r.reproductionStatus,
          evidence:r.evidence
        }, null, 2))}>Tải kết quả JSON</a>
      </details>}</div>)}</section>}
    <section><h3>Thao tác · {ir.steps.length}</h3>
      {ir.warnings.map((w,i) => <p role="alert" key={i}>{w}</p>)}
      {ir.steps.map(s => <div className="item" key={s.order}>
        <b>{s.order}. {action[s.type]}</b><code>{s.locator?.value || (s.type === 'navigate' ? s.url : '')}</code>
        <span>{s.paramKey || String(s.value ?? '')}</span>
        {s.status !== 'ready' && <strong>{s.type === 'unsupported' ? s.notes.join(' ') : s.status}</strong>}
      </div>)}
    </section>
    <section><h3>Dấu hiệu lỗi · {ir.errorSignatures.length}</h3>
      {ir.errorSignatures.length > 1 && <p className="hint">Phiên có nhiều lỗi. Chọn lỗi chính để hệ thống kết luận theo lỗi đó. Nếu chưa chọn, lượt chạy phải gặp lại tất cả mới được tính là tái hiện.</p>}
      {ir.errorSignatures.map((e,i) => <div className="issue" key={i}>
        <b>{e.kind} {e.httpStatus} {e.httpMethod} {e.urlPattern}</b>
        {e.relatedStepOrder && <span> · Bước {e.relatedStepOrder}</span>}
        <div>{e.messagePattern}</div>
        {ir.errorSignatures.length > 1 && can('edit') && <label><input type="radio" name="primary" checked={primary === i} disabled={busy} onChange={() => choose(i)}/> Lỗi chính</label>}
      </div>)}
      {primary !== null && ir.errorSignatures.length > 1 && can('edit') && <button className="light" disabled={busy} onClick={() => choose(null)}>Bỏ chọn lỗi chính</button>}
    </section>
    <SpecEditor id={id} code={code} saved={specs} can={can} onSaved={spec => setData(old => ({...old, specs:[spec, ...old.specs]}))}/>
  </article>;
}

function Login({onLogin}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const {username, password} = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError('');
    try { onLogin((await call('/auth/login', 'POST', {username, password})).user); }
    catch (e) { setError(e.message); form.elements.password.value = ''; }
    finally { setBusy(false); }
  }
  return <main className="single"><article><h2>Đăng nhập</h2>
    <form className="stack" onSubmit={submit}>
      <label>Tên đăng nhập<input name="username" autoComplete="username" autoCapitalize="none" required autoFocus/></label>
      <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required/></label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy}>Đăng nhập</button>
    </form></article></main>;
}

function Account({user, can}) {
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function act(work, message) {
    setError('');
    setNotice('');
    try {
      await work();
      setNotice(message);
      return true;
    } catch (e) { setError(e.message); }
  }
  useEffect(() => { if (can('admin')) void act(async () => setUsers(await call('/users')), ''); }, []);
  async function password(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const {current, password} = Object.fromEntries(new FormData(form));
    if (await act(() => call('/auth/password', 'POST', {current, password}), 'Đã đổi mật khẩu.')) form.reset();
  }
  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const {username, password, role} = Object.fromEntries(new FormData(form));
    if (await act(async () => setUsers(await call('/users', 'POST', {username, role, ...(password && {password})})),
      'Đã lưu tài khoản ' + username + '.')) form.reset();
  }
  async function remove(username) {
    if (confirm('Xóa tài khoản ' + username + '?')) {
      await act(async () => setUsers(await call('/users/' + username, 'DELETE')), 'Đã xóa tài khoản ' + username + '.');
    }
  }
  return <main className="single"><article>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <h2>Tài khoản {user.username}</h2>
    <form className="stack" onSubmit={password}>
      <label>Mật khẩu hiện tại<input name="current" type="password" autoComplete="current-password" required/></label>
      <label>Mật khẩu mới, ít nhất 12 ký tự<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} required/></label>
      <button>Đổi mật khẩu</button>
    </form>
    {can('admin') && <section><h3>Người dùng</h3>
      {users.map(u => <div className="item" key={u.username}><b>{u.username}</b><span>{roles[u.role]}</span>
        {u.username !== user.username && <button className="danger" onClick={() => remove(u.username)}>Xóa</button>}</div>)}
      <h3>Thêm hoặc cập nhật</h3>
      <p className="hint">Nhập tên đã có để đổi vai trò. Bỏ trống mật khẩu nếu muốn giữ mật khẩu cũ. Người dùng đó sẽ phải đăng nhập lại.</p>
      <form className="stack" onSubmit={save}>
        <label>Tên đăng nhập<input name="username" pattern="[a-z0-9][a-z0-9._\-]{2,31}" autoComplete="off" autoCapitalize="none" required/></label>
        <label>Mật khẩu<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256}/></label>
        <label>Vai trò<select name="role">{Object.entries(roles).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
        <button>Lưu tài khoản</button>
      </form></section>}
  </article></main>;
}

function Sessions({can, onShop}) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [id, setId] = useState(location.hash.slice(1));
  const latest = useRef(0);
  async function load(offset = 0, q = query) {
    const request = ++latest.current;
    try {
      const data = await get('?' + new URLSearchParams({offset, q}));
      if (request !== latest.current) return;
      setList(old => offset ? {...data, sessions:[...old.sessions, ...data.sessions]} : data);
      setId(old => old || data.sessions[0]?.id);
      onShop(data.shop);
      setError('');
    } catch (e) { if (request === latest.current) setError(e.message); }
  }
  useEffect(() => { void load(); }, []);
  function select(next) {
    history.replaceState(null, '', next ? '#' + next : location.pathname);
    setId(next);
  }
  return <main>
    <aside><div className="row"><h3>Phiên gần đây</h3><button className="light" onClick={() => load()}>Làm mới</button></div>
      <form role="search" onSubmit={e => { e.preventDefault(); void load(); }}>
        <input type="search" aria-label="Tìm phiên" placeholder="Tìm theo URL, dự án, mã phiên" maxLength={200} value={query} onChange={e => setQuery(e.target.value)}/>
      </form>
      {error && <p role="alert">{error}</p>}
      {list?.sessions.map(s => <button className="session" key={s.id} aria-pressed={s.id === id} onClick={() => select(s.id)}>
        <b>{date(s.started)}</b><span>{s.count} sự kiện · {s.errors} lỗi</span>
      </button>)}
      {list && !list.total && <p className="hint">Không có phiên phù hợp.</p>}
      {list && list.sessions.length < list.total && <button className="light" onClick={() => load(list.sessions.length)}>
        Tải thêm ({list.sessions.length}/{list.total})</button>}
    </aside>
    {id && list ? <Details key={id} id={id} can={can} onDeleted={() => { select(''); void load(); }}/> : list && <article><h2>Chưa chọn phiên</h2>
      <p>Chọn một phiên trong danh sách, hoặc ghi phiên mới trên ứng dụng đã tích hợp SDK.</p>
      {list.shop && <a href={list.shop + '/products'}>Mở Demo Shop →</a>}</article>}
  </main>;
}

function App() {
  const [session, setSession] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState('sessions');
  const [shop, setShop] = useState();
  useEffect(() => {
    call('/auth/me').then(setSession).catch(e => setError(e.message));
    const signedOut = () => setSession(old => old && {...old, user:undefined});
    window.addEventListener('signed-out', signedOut);
    return () => window.removeEventListener('signed-out', signedOut);
  }, []);
  const user = session?.user;
  const can = permission => !!user?.can.includes(permission);
  async function logout() {
    try {
      await call('/auth/logout', 'POST');
      setPage('sessions');
      setSession(old => ({...old, user:undefined}));
    } catch (e) { setError(e.message); }
  }
  return <>
    <header><b>Bug Repro</b>
      {user && <button className="nav" aria-current={page === 'sessions'} onClick={() => setPage('sessions')}>Phiên ghi</button>}
      {user && session.enabled && <button className="nav" aria-current={page === 'account'} onClick={() => setPage('account')}>Tài khoản</button>}
      {user && shop && <a href={shop + '/products'}>Mở Demo Shop ↗</a>}
      {user && session.enabled && <button className="nav" onClick={logout}>Đăng xuất</button>}</header>
    {error && <p role="alert">{error}</p>}
    {session && !user && <Login onLogin={next => { setError(''); setSession(old => ({...old, user:next})); }}/>}
    {user && (page === 'account' ? <Account user={user} can={can}/> : <Sessions can={can} onShop={setShop}/>)}
  </>;
}
createRoot(document.getElementById('root')).render(<App/>);

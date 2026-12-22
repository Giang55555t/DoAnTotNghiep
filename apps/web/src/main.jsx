import React, {useState, useEffect, useRef} from 'react';
import {createRoot} from 'react-dom/client';

const date = time => new Date(time).toLocaleString('vi-VN');
const action = {navigate:'Đi tới', click:'Nhấn', fill:'Nhập', check:'Đánh dấu', select:'Chọn', unsupported:'Chưa hỗ trợ'};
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

async function get(path, options) {
  const response = await fetch('/sessions' + path, options);
  if (response.status === 400) throw Error('Dữ liệu thử không hợp lệ. Hãy kiểm tra các tham số.');
  if (!response.ok) throw Error(response.status === 409 ? 'Đã có phiên đang chạy.' : 'Không thể tải dữ liệu. Hãy thử lại.');
  return response.json();
}

function Details({id}) {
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
      const result = await get('/' + id + '/' + mode, {
        method:'POST', headers:{'X-Replay':'1','Content-Type':'application/json'},
        body:JSON.stringify({params})
      });
      setData({...data, runs:[result, ...data.runs]});
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  if (!data) return <p>{error || 'Đang tải…'}</p>;
  const {ir, code, runs} = data;
  return <article>
    <small>DEMO SHOP · {ir.appVersion}</small>
    <h2>{ir.startUrl}</h2>
    {ir.requiredParams.length > 0 && <fieldset ref={fields} disabled={busy}>
      <legend>Dữ liệu thử cho lần chạy này</legend>
      <p>Chỉ nhập dữ liệu giả lập. Các ô sẽ được xóa khi bạn bắt đầu chạy.</p>
      <div className="row">{ir.requiredParams.map(key =>
        <label key={key}>{key}
          <input name={key} type="password" required maxLength={4096} autoComplete="off"/>
        </label>)}</div>
    </fieldset>}
    <div className="row">
      <button disabled={busy} onClick={() => run('reproduce')}>Tái hiện lỗi</button>
      <button disabled={busy} className="light" onClick={() => run('regression')}>Kiểm tra bản sửa</button>
      {busy && <span role="status">Đang chạy Chromium…</span>}
    </div>
    {error && <p role="alert">{error}</p>}
    {runs.length > 0 && <section><h3>Lịch sử chạy</h3>{runs.map(r =>
      <div key={r.at} className="item"><time>{date(r.at)}</time>
      <b>{r.mode === 'regression' ? 'Bản sửa' : 'Bản lỗi'}</b>
      <strong>{r.regressionStatus || r.reproductionStatus}</strong>
      <span>{r.regressionStatus === 'fixed' ? 'Không còn ghi nhận lỗi gốc.' : r.summary}</span>
      {r.evidence && <details>
        <summary>{r.durationMs} ms · {r.evidence.steps.length} bước · {r.evidence.errors.length} lỗi
          {r.evidence.checks?.length > 0 && <> · {r.evidence.checks.filter(c => c.passed).length}/{r.evidence.checks.length} kiểm tra nghiệp vụ đạt</>}
        </summary>
        <BusinessChecks checks={r.evidence.checks}/>
        <ol>{r.evidence.steps.map(step => <li key={step.order}>
          {action[step.type]} · {step.completed ? 'Hoàn tất' : 'Gián đoạn'} · {step.durationMs} ms
        </li>)}</ol>
        {r.evidence.errors.map((e,i) => <div key={i}>{e.kind} {e.httpStatus}</div>)}
        <a download={'run-'+r.at+'.json'} href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify({
          at:r.at, mode:r.mode, durationMs:r.durationMs, status:r.regressionStatus || r.reproductionStatus,
          evidence:r.evidence
        }, null, 2))}>Tải kết quả JSON</a>
      </details>}</div>)}</section>}
    <section><h3>Thao tác · {ir.steps.length}</h3>
      {ir.warnings.map((w,i) => <p role="alert" key={i}>{w}</p>)}
      {ir.steps.map(s => <div className="item" key={s.order}>
        <b>{s.order}. {action[s.type]}</b><code>{s.locator?.value || s.url}</code>
        <span>{s.paramKey || String(s.value ?? '')}</span>
        {s.status !== 'ready' && <strong>{s.status}</strong>}
      </div>)}
    </section>
    <section><h3>Dấu hiệu lỗi · {ir.errorSignatures.length}</h3>
      {ir.errorSignatures.map((e,i) => <div className="issue" key={i}>
        <b>{e.kind} {e.httpStatus} {e.httpMethod} {e.urlPattern}</b>
        {e.relatedStepOrder && <span> · Bước {e.relatedStepOrder}</span>}
        <div>{e.messagePattern}</div>
      </div>)}
    </section>
    <section><div className="row"><h3>Playwright</h3>
      {code && <a download={id+'.spec.ts'} href={'data:text/plain;charset=utf-8,'+encodeURIComponent(code)}>Tải .spec.ts</a>}</div>
      {code ? <pre>{code}</pre> : <p>Không thể sinh mã. Kiểm tra URL và tham số của phiên.</p>}
    </section>
  </article>;
}

function App() {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [id, setId] = useState(location.hash.slice(1));
  async function load() {
    try {
      const data = await get('');
      setList(data);
      setId(old => data.sessions.some(s => s.id === old) ? old : data.sessions[0]?.id);
      setError('');
    } catch (e) { setError(e.message); }
  }
  useEffect(() => { void load(); }, []);
  return <>
    <header><b>Bug Repro</b><span>Phiên ghi</span>
      {list && <a href={list.shop + '/products'}>Mở Demo Shop ↗</a>}</header>
    <main>
      <aside><div className="row"><h3>Phiên gần đây</h3><button className="light" onClick={load}>Làm mới</button></div>
        {error && <p role="alert">{error}</p>}
        {list?.sessions.map(s => <button className="session" key={s.id} aria-pressed={s.id === id}
          onClick={() => { history.replaceState(null,'','#'+s.id); setId(s.id); }}>
          <b>{date(s.started)}</b><span>{s.count} sự kiện · {s.errors} lỗi</span>
        </button>)}
      </aside>
      {id && list ? <Details key={id} id={id}/> : list && <article><h2>Ghi phiên đầu tiên</h2>
        <p>Mở Demo Shop, chọn Bắt đầu ghi rồi nhấn nút xem khuyến mãi. Dừng ghi để lưu phiên và xem lỗi tại đây.</p>
        <a href={list.shop+'/products'}>Mở Demo Shop →</a></article>}
    </main>
  </>;
}
createRoot(document.getElementById('root')).render(<App/>);

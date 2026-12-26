const recordButton = document.querySelector('#record');
const recordStatus = document.querySelector('#record-status');
const sessionsLink = document.querySelector('#sessions');
let recoveryUnavailable = false;
const options = {
  endpoint: recordButton.dataset.endpoint,
  ingestKey: recordButton.dataset.key || undefined,
  projectId: 'demo-shop',
  appVersion: recordButton.dataset.version,
  recoveryKey: 'bug-repro:demo-shop:v1',
  onRecoveryError() {
    recoveryUnavailable = true;
    recordStatus.textContent = 'Không thể lưu tạm. Giữ trang này mở đến khi lưu xong.';
  }
};
let activeSession = BugRecorder.resumeRecording(options);

function updateButton() {
  recordButton.setAttribute('aria-pressed', String(Boolean(activeSession && !activeSession.stopped)));
  recordButton.textContent = activeSession?.stopped ? 'Thử lưu lại' : activeSession ? 'Dừng và lưu' : 'Bắt đầu ghi';
}

async function toggleRecording() {
  if (recordButton.disabled) return;
  recordButton.disabled = true;
  try {
    if (!activeSession) {
      recoveryUnavailable = false;
      activeSession = BugRecorder.startRecording(options);
      if (!recoveryUnavailable) recordStatus.textContent = 'Đang ghi thao tác trong thẻ này';
    } else {
      recordStatus.textContent = 'Đang lưu…';
      const session = await activeSession.stop();
      activeSession = undefined;
      sessionsLink.hash = session.sessionId;
      recordStatus.textContent = 'Đã lưu phiên · ' + session.errors.length + ' lỗi';
    }
  } catch {
    recordStatus.textContent = recoveryUnavailable
      ? 'Chưa thể lưu. Đừng tải lại trang, hãy thử lưu lại khi có mạng.'
      : 'Không thể ghi hoặc lưu phiên. Kiểm tra kết nối rồi thử lại.';
  } finally {
    recordButton.disabled = false;
    updateButton();
  }
}

function retryPending() {
  if (activeSession?.stopped && navigator.onLine) void toggleRecording();
}

window.addEventListener('online', retryPending);
window.addEventListener('demo-business-error', e => activeSession?.reportBusinessError(e.detail));
recordButton.addEventListener('click', toggleRecording);
updateButton();
if (activeSession && !recoveryUnavailable) {
  recordStatus.textContent = activeSession.stopped ? 'Phiên đang chờ gửi' : 'Đã khôi phục phiên và tiếp tục ghi';
  retryPending();
}

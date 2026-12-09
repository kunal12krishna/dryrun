const log = document.getElementById('log');
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
window.spikeResult = null;
worker.onmessage = ({ data }) => {
  if (data.done) window.spikeResult = data;
  log.textContent += `\n${JSON.stringify(data)}`;
};
worker.onerror = (e) => {
  window.spikeResult = { done: true, fatal: e.message };
};
log.textContent += `\ncrossOriginIsolated=${self.crossOriginIsolated}`;

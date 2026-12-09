const log = document.getElementById('log');
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const sab = new SharedArrayBuffer(4);
  const interrupt = new Int32Array(sab);
  window.result = null;
  w.onmessage = ({ data }) => {
    log.textContent += '\n' + JSON.stringify(data);
    if (data.stage === 'looping') setTimeout(() => { interrupt[0] = 2; }, 300); // SIGINT
    if (data.done) window.result = data;
  };
  w.onerror = (e) => (window.result = { done: true, fatal: e.message });
  w.postMessage({ sab });

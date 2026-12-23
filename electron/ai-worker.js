// Runs the cut-out models in their own process so heavy AI work never blocks or crashes the app.
const fs = require('fs'), os = require('os');
const ort = require('onnxruntime-node');
const sessions = {};
process.on('message', async (m) => {
  try {
    if (!sessions[m.model]) sessions[m.model] = await ort.InferenceSession.create(fs.readFileSync(m.model), { intraOpNumThreads: Math.max(1, Math.min(8, os.cpus().length - 1)), graphOptimizationLevel: 'all' });
    const s = sessions[m.model]; const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', new Float32Array(m.data), m.dims) });
    const o = r[s.outputNames[0]].data; process.send({ id: m.id, out: Float32Array.from(o) });
  } catch (e) { process.send({ id: m.id, err: String(e && e.message || e) }); }
});
process.send({ ready: true });

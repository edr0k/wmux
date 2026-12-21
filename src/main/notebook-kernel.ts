// Fork: Jupyter kernels for the notebook view. One `python -u -c BRIDGE` per
// notebook surface; the bridge drives the kernel through jupyter_client and
// talks JSON lines over stdin/stdout. No Node dependency, the protocol stays
// with the official library.

import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import type { WebContents } from 'electron';

export const NOTEBOOK_BRIDGE = String.raw`
import sys, json, threading, queue
try:
    from jupyter_client import KernelManager
except Exception as e:
    sys.stdout.write(json.dumps({'fatal': 'missing', 'detail': str(e)}) + '\n'); sys.stdout.flush(); sys.exit(0)
lock = threading.Lock()
def emit(o):
    with lock:
        sys.stdout.write(json.dumps(o) + '\n'); sys.stdout.flush()
try:
    km = KernelManager(kernel_name='python3')
    km.start_kernel(cwd=sys.argv[1])
    kc = km.client(); kc.start_channels(); kc.wait_for_ready(timeout=60)
except Exception as e:
    emit({'fatal': 'start', 'detail': str(e)}); sys.exit(0)
q = queue.Queue()
def reader():
    for line in sys.stdin:
        try: m = json.loads(line)
        except Exception: continue
        if m.get('op') == 'interrupt': km.interrupt_kernel()
        else: q.put(m)
    q.put({'op': 'quit'})
threading.Thread(target=reader, daemon=True).start()
emit({'ready': True})
while True:
    m = q.get(); op = m.get('op')
    if op == 'quit': break
    if op == 'restart':
        try:
            km.restart_kernel(now=True); kc.wait_for_ready(timeout=60); emit({'ready': True, 'restarted': True})
        except Exception as e:
            emit({'fatal': 'start', 'detail': str(e)}); break
        continue
    if op != 'exec': continue
    cid = m.get('id'); count = None
    msg_id = kc.execute(m.get('code', ''), allow_stdin=False)
    while True:
        try: msg = kc.get_iopub_msg(timeout=1)
        except queue.Empty:
            if not km.is_alive():
                emit({'id': cid, 'output': {'output_type': 'error', 'ename': 'KernelDied', 'evalue': 'the kernel died', 'traceback': []}}); break
            continue
        if msg.get('parent_header', {}).get('msg_id') != msg_id: continue
        t = msg['msg_type']; c = msg['content']
        if t == 'status' and c.get('execution_state') == 'idle': break
        if t == 'execute_input': count = c.get('execution_count')
        elif t == 'stream': emit({'id': cid, 'output': {'output_type': 'stream', 'name': c.get('name'), 'text': c.get('text', '')}})
        elif t in ('display_data', 'execute_result'):
            o = {'output_type': t, 'data': c.get('data', {}), 'metadata': c.get('metadata', {})}
            if t == 'execute_result': o['execution_count'] = c.get('execution_count')
            emit({'id': cid, 'output': o})
        elif t == 'error': emit({'id': cid, 'output': {'output_type': 'error', 'ename': c.get('ename'), 'evalue': c.get('evalue'), 'traceback': c.get('traceback', [])}})
        elif t == 'clear_output': emit({'id': cid, 'clear': True})
    emit({'id': cid, 'done': True, 'count': count})
try:
    kc.stop_channels(); km.shutdown_kernel(now=True)
except Exception: pass
`;

interface Kernel { proc: ChildProcessWithoutNullStreams; owner: WebContents }
const kernels = new Map<string, Kernel>();

export type KernelEvent = Record<string, unknown>;

/** Start (or restart from scratch) the kernel for `key`, in `cwd`. */
export function startKernel(key: string, cwd: string, owner: WebContents, send: (e: KernelEvent) => void, python = 'python'): void {
  stopKernel(key);
  const proc = spawn(python, ['-u', '-c', NOTEBOOK_BRIDGE, cwd], {
    cwd,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    windowsHide: true,
  });
  kernels.set(key, { proc, owner });
  let buf = '';
  let stderr = '';
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk: string) => {
    buf += chunk;
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try { send(JSON.parse(line)); } catch { /* not ours */ }
    }
  });
  proc.stderr.setEncoding('utf8');
  proc.stderr.on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-4000); });
  proc.on('error', (err) => send({ fatal: 'spawn', detail: String(err.message) }));
  proc.on('exit', (code) => {
    if (kernels.get(key)?.proc !== proc) return;
    kernels.delete(key);
    send({ exited: true, code, detail: stderr.trim().split('\n').slice(-5).join('\n') });
  });
  owner.once('destroyed', () => stopKernel(key));
}

function write(key: string, msg: object): boolean {
  const k = kernels.get(key);
  if (!k || !k.proc.stdin.writable) return false;
  k.proc.stdin.write(JSON.stringify(msg) + '\n');
  return true;
}

export const execCell = (key: string, id: string, code: string) => write(key, { op: 'exec', id, code });
export const interruptKernel = (key: string) => write(key, { op: 'interrupt' });
export const restartKernel = (key: string) => write(key, { op: 'restart' });

export function stopKernel(key: string): void {
  const k = kernels.get(key);
  if (!k) return;
  kernels.delete(key);
  // Closing stdin makes the bridge shut its kernel down; kill if it lingers.
  try { k.proc.stdin.end(); } catch { /* gone */ }
  const timer = setTimeout(() => { try { k.proc.kill(); } catch { /* gone */ } }, 3000);
  k.proc.once('exit', () => clearTimeout(timer));
}

export function stopAllKernels(): void {
  for (const key of [...kernels.keys()]) stopKernel(key);
}

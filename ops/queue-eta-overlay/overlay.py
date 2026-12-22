#!/usr/bin/env python3
# Queue position + ETA overlay (aerobeat-web-assembly-0h53s) for an esbuild Lambda index.mjs.
# Usage: overlay.py <in index.mjs> <out index.mjs>
# Source: this branch (review/0h53s-queue-eta) plus vendor-aws review/0h53s-queue-eta.
import sys, subprocess
from pathlib import Path
src, dst = Path(sys.argv[1]), Path(sys.argv[2])
svc = Path(__file__).resolve().parents[2]
b = src.read_text()
def fast_posts():
    # POSTs never wait for the estimate; polls supply it.
    global b
    old, new = '...await queueFields(submitted)', '...await queueFields({ ...submitted, wait: false })'
    n, done = b.count(old), b.count(new); assert (n, done) in ((3, 0), (0, 3)), (n, done)
    b = b.replace(old, new)
def recheck_launch():
    # Requests never launch EC2; the one-minute queue-recheck event does.
    global b
    assert b.count('event.job === "queue-recheck"') == 1, 'base has no queue-recheck handler'
    old, new = 'onQueued: launcher ? () => launcher.ensureWorker() : void 0', 'onQueued: void 0'
    n, done = b.count(old), b.count(new); assert (n, done) in ((2, 0), (0, 2)), (n, done)
    b = b.replace(old, new)
def patch(old, new):
    global b
    n = b.count(old); assert n == 1, (n, old[:90]); b = b.replace(old, new)
mod = (svc / 'src/domain/queue-estimate.js').read_text()
mod = '\n'.join(l.replace('export ', '') for l in mod.splitlines() if not l.startswith('import '))
anchor = 'function createApi({'
iife = 'const { createQueueEstimator } = (() => {\n' + mod + '\nreturn { createQueueEstimator };\n})();\n'
head, tail = 'const { createQueueEstimator } = (() => {\n', 'return { createQueueEstimator };\n})();\n'
if b.count(head) == 1:
    # Base already carries an earlier overlay: refresh only the estimator module.
    i = b.index(head); j = b.index(tail, i) + len(tail)
    b = b[:i] + iife + b[j:]
    fast_posts()
    recheck_launch()
    dst.write_text(b)
    subprocess.run(['node', '--check', str(dst)], check=True)
    print('overlay ok (estimator refreshed)', dst)
    sys.exit(0)
patch(anchor, iife + anchor)
# Vendor queue: timestamps + projected summary scan.
patch('UpdateExpression: "SET #s = :l, leaseId = :lid, leaseExpiresAt = :exp ADD attempts :one"',
      'UpdateExpression: "SET #s = :l, leaseId = :lid, leaseExpiresAt = :exp, leasedAt = :now ADD attempts :one"')
patch('UpdateExpression: "SET #s = :done, leaseId = :n, leaseExpiresAt = :z",',
      'UpdateExpression: "SET #s = :done, leaseId = :n, leaseExpiresAt = :z, doneAt = :at",')
patch('ExpressionAttributeValues: { ":done": "done", ":n": null, ":z": 0, ":mine": leaseId }',
      'ExpressionAttributeValues: { ":done": "done", ":n": null, ":z": 0, ":mine": leaseId, ":at": Date.now() }')
patch('''        const out = await doc.send(new import_lib_dynamodb3.ScanCommand({ TableName: table, ConsistentRead: true, ExclusiveStartKey: start }));
        items.push(...out.Items ?? []);
        start = out.LastEvaluatedKey;
      } while (start);
      return items;
    }
  };
}
function createDynamoTakedownStore(''', '''        const out = await doc.send(new import_lib_dynamodb3.ScanCommand({ TableName: table, ConsistentRead: true, ExclusiveStartKey: start }));
        items.push(...out.Items ?? []);
        start = out.LastEvaluatedKey;
      } while (start);
      return items;
    },
    async listSummary() {
      const items = [];
      let start;
      do {
        const out = await doc.send(new import_lib_dynamodb3.ScanCommand({ TableName: table, ExclusiveStartKey: start, ProjectionExpression: "id, #s, #p, priority, enqueuedAt, leaseExpiresAt, leasedAt, doneAt", ExpressionAttributeNames: { "#s": "state", "#p": "provider" } }));
        items.push(...out.Items ?? []);
        start = out.LastEvaluatedKey;
      } while (start);
      return items;
    }
  };
}
function createDynamoTakedownStore(''')
# Service: pass the fresh row through; add fields to 202s and polls.
patch('return { jobId: item.id, state: item.state, attempts: item.attempts, error: item.lastError, chartKey: chartKeyValue, record: record3 };',
      'return { jobId: item.id, state: item.state, attempts: item.attempts, error: item.lastError, chartKey: chartKeyValue, record: record3, item };')
patch('), jobId: item.id, chartKey: pendingKey, fresh };', '), jobId: item.id, chartKey: pendingKey, fresh, item };')
patch('isKnownPublicSong, accountData, options = {} }) {',
      'isKnownPublicSong, accountData, queueEstimate, options = {} }) {\n  const queueFields = async (job) => queueEstimate && await queueEstimate.estimate(job) || {};')
for old in ['body: { state: submitted.state, counted: false, jobId: submitted.jobId, chartKey: submitted.chartKey } }',
            'body: { state: submitted.state, counted, jobId: submitted.jobId, chartKey: submitted.chartKey } }']:
    patch(old, old[:-4] + ', ...await queueFields(submitted) } }')
patch('body: { state: submitted.state, jobId: submitted.jobId, chartKey: submitted.chartKey }',
      'body: { state: submitted.state, jobId: submitted.jobId, chartKey: submitted.chartKey, ...await queueFields(submitted) }')
patch('attempts: status.attempts,', 'attempts: status.attempts,\n            ...await queueFields(status),')
patch('  const api = createApi({ leaderboard,',
      '  const queueEstimate = createQueueEstimator({ list: () => stores.queue.listSummary(), get: (id) => stores.queue.get(id), log: (m) => console.log(m) });\n  const api = createApi({ queueEstimate, leaderboard,')
fast_posts()
recheck_launch()
dst.write_text(b)
subprocess.run(['node', '--check', str(dst)], check=True)
print('overlay ok', dst)

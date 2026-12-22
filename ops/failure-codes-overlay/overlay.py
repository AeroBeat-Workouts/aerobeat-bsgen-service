#!/usr/bin/env python3
# Failure codes overlay (l18vb part 3, API half). Apply AFTER ops/restart-limit-overlay.
# GET on a failed job adds code + retryable (null when unknown). Requeues clear the old code
# and the reclaim count, so a restarted worker_lost job starts fresh. Worker half ships separately.
# Source: service + vendor review/l18vb-failure-codes. Usage: overlay.py <in index.mjs> <out index.mjs>
import subprocess, sys
from pathlib import Path
service = Path(__file__).resolve().parents[2]
src, dst = Path(sys.argv[1]), Path(sys.argv[2]); b = src.read_text()
def patch(old, new):
    global b
    n = b.count(old); assert n == 1, (n, old[:90]); b = b.replace(old, new)
rule = (service / 'src/domain/job-failure.js').read_text().replace('// @ts-check\n', '').replace('export ', '')
patch('var { RESTART_SETTING, restartLimit, admitRestart } = (() => {', 'var { MAX_RECLAIMS, failureCode, failureRetryable } = (() => {\n' + rule + 'return { MAX_RECLAIMS, failureCode, failureRetryable };\n})();\nvar { RESTART_SETTING, restartLimit, admitRestart } = (() => {')
patch('  restart_limited: { httpStatus: 429, retryable: true },\n', '  restart_limited: { httpStatus: 429, retryable: true },\n  worker_lost: { httpStatus: 503, retryable: true },\n')
patch('UpdateExpression: "SET #s = :q, leaseId = :n, leaseExpiresAt = :z, priority = :p, inputDigest = :d, lastError = :n, payload = :pl",',
      'UpdateExpression: "SET #s = :q, leaseId = :n, leaseExpiresAt = :z, priority = :p, inputDigest = :d, lastError = :n, payload = :pl REMOVE lastErrorCode, reclaims",')
patch('lastError = :n, payload = :pl, restarts = :new",', 'lastError = :n, payload = :pl, restarts = :new REMOVE lastErrorCode, reclaims",')
patch('      return { jobId: item.id, state: item.state, attempts: item.attempts, error: item.lastError, chartKey: chartKeyValue, record: record3, item };',
      '      const code = item.state === "failed" ? item.lastErrorCode ?? null : null;\n      return { jobId: item.id, state: item.state, attempts: item.attempts, error: item.lastError, code, retryable: item.state === "failed" ? failureRetryable(code) : null, chartKey: chartKeyValue, record: record3, item };')
patch('...status.state === "failed" ? { error: status.error } : {},', '...status.state === "failed" ? { error: status.error, code: status.code, retryable: status.retryable } : {},')
dst.write_text(b)
subprocess.run(['node', '--check', str(dst)], check=True)
print('failure codes overlay ok', dst)

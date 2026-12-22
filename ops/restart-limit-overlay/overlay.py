#!/usr/bin/env python3
# Restart limit overlay (l18vb part 1) for an esbuild Lambda index.mjs. API only.
# Source: service + vendor review/l18vb-restart-limit. Reads that source, so the bundle cannot drift from it.
# Usage: overlay.py <in index.mjs> <out index.mjs>
import re, subprocess, sys
from pathlib import Path
here = Path(__file__).resolve(); service = here.parents[2]; vendor = service.parent / 'aerobeat-vendor-aws'
src, dst = Path(sys.argv[1]), Path(sys.argv[2]); b = src.read_text()
def patch(old, new):
    global b
    n = b.count(old); assert n == 1, (n, old[:90]); b = b.replace(old, new)
def cut(text, start, end):
    i = text.index(start); return text[i:text.index(end, i)]
aws = lambda s: re.sub(r'new (Update|Get)Command\(', r'new import_lib_dynamodb3.\1Command(', s)
v = (vendor / 'src/index.js').read_text(); g = (service / 'src/pipeline/generate.js').read_text(); h = (service / 'src/api/handler.js').read_text()

# The rule, in its own scope.
rule = (service / 'src/domain/restart-limit.js').read_text().replace('// @ts-check\n', '').replace('export ', '')
patch('function createDynamoQueueStore({', 'var { RESTART_SETTING, restartLimit, admitRestart } = (() => {\n' + rule + 'return { RESTART_SETTING, restartLimit, admitRestart };\n})();\nfunction createDynamoQueueStore({')
patch('  rate_limited: { httpStatus: 429, retryable: true },\n', '  rate_limited: { httpStatus: 429, retryable: true },\n  restart_limited: { httpStatus: 429, retryable: true },\n')
patch('      "youtube.paidPerHour": 10\n', '      "youtube.paidPerHour": 10,\n      "conversion.restartsPerDay": 3\n')

# Queue store: atomic restart and reset.
i = b.index('function createDynamoQueueStore({'); j = b.index('function createDynamoTakedownStore({', i); q = b[i:j]
def qpatch(old, new):
    global q
    assert q.count(old) == 1, (q.count(old), old[:90]); q = q.replace(old, new)
restart = aws(cut(v, '  // A player starts a finished row again.', '  return {\n    /** @param {{intermediateKey').replace('get(existing.id)', 'get2(existing.id)'))
qpatch('  return {\n    /** @param {{intermediateKey', restart + '  return {\n    /** @param {{intermediateKey')
qpatch('      if (existing) {\n        const out', '      if (existing && spec.restartLimit) return restart(existing, spec, await spec.restartLimit());\n      if (existing) {\n        const out')
qpatch('    findByKey,\n    joinLive,\n', '    findByKey,\n    joinLive,\n' + aws(cut(v, "    /** Forget a job's restarts", '    /** @param {string} id */\n    async get(id)')))
b = b[:i] + q + b[j:]

# Pipeline: pass the limit for player requests; name the retry time.
limit = cut(g, '        // Read only when a finished row', '      if (!item) throw new ServiceError("compute_unavailable", "work disappeared').replace('undefined', 'void 0')
patch('chartKey: isSelected(p3.recipe) ? p3.baseKey : p3.key, purpose }\n      });\n', 'chartKey: isSelected(p3.recipe) ? p3.baseKey : p3.key, purpose },\n' + limit)
patch('    async jobStatus(jobId, recipeInput = {}) {', cut(g, '    async resetRestarts(jobId) {', '    /**\n     * @param {string} jobId\n     * @returns') .rstrip() + '\n    async jobStatus(jobId, recipeInput = {}) {')
# Admin reset route.
patch('        if (parts[2] === "settings" && settings) {\n', cut(h, '        // POST /v1/admin/requests/:jobId/reset-restarts', '        // GET/PUT /v1/admin/settings') + '        if (parts[2] === "settings" && settings) {\n')
dst.write_text(b)
subprocess.run(['node', '--check', str(dst)], check=True)
print('restart limit overlay ok', dst)

#!/usr/bin/env python3
"""Container-only, opt-in benchmark of shipped analyzer defaults, not storage CLI.

Run twice in fresh --cpus=2 --memory=4g containers, passing BASELINE LONG LABEL.
All media/JSON stays private. Repetition is not a real long workout.
"""
import contextlib
import importlib.util
import json
from pathlib import Path
import resource
import sys
import time

service = Path('/app/aerobeat-bsgen-service/scripts')
sys.path.insert(0, str(service))
spec = importlib.util.spec_from_file_location('shipped_video_analyzer', service / 'analyze-workout-video.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
model = '/opt/aerobeat/models/pose_landmarker_lite.task'
results = []
process_started = time.monotonic()
for label, media in [('baseline', sys.argv[1]), ('repeated_30min', sys.argv[2])]:
    before = resource.getrusage(resource.RUSAGE_SELF)
    started = time.monotonic()
    with contextlib.redirect_stdout(sys.stderr):
        dto = module.analyze(media, 'front', model)  # Shipped defaults, no override.
    after = resource.getrusage(resource.RUSAGE_SELF)
    result = {'input': label, 'wallSec': time.monotonic() - started,
              'userCpuSec': after.ru_utime - before.ru_utime,
              'systemCpuSec': after.ru_stime - before.ru_stime,
              'processCumulativePeakRssKiB': after.ru_maxrss, 'dto': dto}
    results.append(result)
    print(json.dumps({'milestone': label, 'wallSec': result['wallSec'], 'sampling': dto.get('sampling')}), file=sys.stderr, flush=True)
    assert dto['status'] == 'partial' and len(dto['observations']) > 0, 'Positive actual model output required'
    assert dto['schemaVersion'] == 1 and dto['metricVersion'] == 'modest2d-v1'
peak = Path('/sys/fs/cgroup/memory.peak')
print(json.dumps({'runLabel': sys.argv[3], 'scope': 'shipped Python function defaults; no S3/Node/storage CLI',
                  'processWallSec': time.monotonic() - process_started,
                  'cgroupMemoryPeakBytes': int(peak.read_text()) if peak.exists() else None,
                  'results': results}, allow_nan=False, indent=2))

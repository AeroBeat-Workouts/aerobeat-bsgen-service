"""Request pacing for the single active he4qe score batch."""
import os
import time
import urllib.error
import urllib.request

# A CLI retry could hide the refusal that should stop this batch.
os.environ['AWS_MAX_ATTEMPTS'] = '1'
_next = 0.0


def pace():
    global _next
    time.sleep(max(0, _next - time.monotonic()))
    _next = time.monotonic() + 1


def read_package(url, die):
    pace()
    try:
        with urllib.request.urlopen(url, timeout=60) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        if error.code in (429, 503):
            die('live GET refused', error.code)
        raise

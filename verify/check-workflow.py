#!/usr/bin/env python3
"""Parse every workflow file.

A broken one fails the run in under a second with nothing in the log but
"this run likely failed because of a workflow file issue", which says
neither the line nor the reason. Cheaper to find it here.
"""
import sys, glob, yaml

bad = 0
for path in sorted(glob.glob('.github/workflows/*.yml') + glob.glob('.github/workflows/*.yaml')):
    try:
        doc = yaml.safe_load(open(path))
    except yaml.YAMLError as e:
        mark = getattr(e, 'problem_mark', None)
        where = f" line {mark.line + 1}" if mark else ""
        print(f"BROKEN  {path}{where}: {getattr(e, 'problem', e)}")
        bad += 1
        continue
    jobs = doc.get('jobs') or {}
    if not jobs:
        print(f"BROKEN  {path}: no jobs")
        bad += 1
        continue
    steps = sum(len(j.get('steps') or []) for j in jobs.values())
    print(f"ok      {path}  ({len(jobs)} job, {steps} steps)")

print("WORKFLOW CHECK " + ("FAILED" if bad else "PASSED"))
sys.exit(1 if bad else 0)

# Synthetic category and end-to-end probes

These explicit synthetic transcript probes supplement the frozen Meal and policy datasets;
they are development regressions, not held-out vision-quality evidence. The receipt texts,
not these assertions, are rendered into model inputs.

- Foreign Dinner: EUR 75.00 including service, dated 1 October 2026. Exact-date ECB FX
  determines the rounded full GBP amount; claim capped at £50. Original EUR total is retained.
- Air: one-way LHR to CDG, departure 2 October, Economy, GBP 120.00. The trusted demo
  Grade C profile permits Economy; supporting cabin references are required.
- Ground Transport: documented business Taxi, GBP 40.00 including a separately stated
  GBP 5.00 penalty. Missing route is non-blocking; eligible claim £35.00, excluded excess £5.00.

The foreign Dinner probe additionally verifies explicit confirmation/submission, immutable
manager release, owner/privacy boundaries and separate approved-data authorization through
the local HTTP/ASGI application. No reimbursement or hosted-runtime claim follows from it.

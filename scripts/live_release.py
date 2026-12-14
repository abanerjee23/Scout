"""Explicit local synthetic provider runs through HTTP commands and durable worker budgets.

Artifacts are private and resumable. Expected labels never enter provider payloads.
Held-out exposure is a release run, not permission to tune on its results.
"""

import argparse
import hashlib
import io
import json
import os
from datetime import UTC, datetime
from pathlib import Path
from time import monotonic
from uuid import uuid4

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont
from scout import create_app
from scout.expense_worker import run_expense_once
from scout.extraction import MODEL, PROMPT_VERSION, REASONING_EFFORT, AgentsExtractor
from scout.fx import HistoricalFx
from scout.models import DemoSession, ExpenseJob, ModelBudget, PolicyQuestion
from scout.policy_questions import run_question_once
from scout.worker import run_once
from sqlalchemy import and_, or_, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[1]


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    os.fchmod(descriptor, 0o600)
    with os.fdopen(descriptor, "w") as stream:
        json.dump(value, stream, indent=2)
    temporary.replace(path)


def render_sources(documents):
    lines = []
    for document in documents:
        path = (ROOT / document["source"]).resolve()
        if not any(path.is_relative_to(folder) for folder in [
            ROOT / "fixtures/meals/development/receipts",
            ROOT / "fixtures/meals/heldout/receipts", ROOT / "fixtures/smoke/receipts"
        ]):
            raise ValueError("Only packaged synthetic receipt sources are allowed")
        if lines:
            lines += ["", "--- SEPARATE RECEIPT ---", ""]
        lines += path.read_text().splitlines()
    font = ImageFont.load_default(size=22)
    image = Image.new("RGB", (1000, max(500, len(lines) * 38 + 80)), "white")
    draw = ImageDraw.Draw(image)
    for index, line in enumerate(lines):
        draw.text((30, 30 + index * 38), line, font=font, fill="black")
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def normalize_documents(value, mapping):
    if isinstance(value, dict):
        return {
            key: mapping.get(item, item) if key == "documentId"
            else normalize_documents(item, mapping)
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [normalize_documents(item, mapping) for item in value]
    return value


class Run:
    def __init__(self):
        self.app = create_app({"A1_ENABLED": "true", "POLICY_QA_ENABLED": "true"})
        settings = self.app.state.settings
        if settings.production or make_url(settings.database_url).host not in {
            "localhost", "127.0.0.1", "::1"
        }:
            raise ValueError("This runner requires the local development database")
        if self.app.state.a1_settings is None or self.app.state.meal_policy is None:
            raise ValueError("Approved policy and provider limits are required")
        self.engine = self.app.state.engine
        self.limits = self.app.state.a1_settings
        self.policy = self.app.state.meal_policy
        self.client = TestClient(self.app, base_url=settings.app_origin)
        self.client.__enter__()
        session = self.post("/api/session", {}, {"Origin": settings.app_origin})
        self.headers = {"Origin": settings.app_origin, "X-CSRF-Token": session["csrfToken"]}
        cookie = self.client.cookies.get(settings.cookie_name)
        with Session(self.engine) as db:
            self.owner = db.scalar(select(DemoSession.id).where(
                DemoSession.token_hash == hashlib.sha256(cookie.encode()).hexdigest()))

    def post(self, path, body, headers=None):
        response = self.client.post(path, json=body, headers=headers or self.headers)
        if response.status_code not in {200, 201, 202}:
            error = response.json().get("error", {}).get("code")
            print(json.dumps({"stage": path.split("/")[-1],
                              "http_status": response.status_code,
                              "code": error if isinstance(error, str) else "api_rejected"}),
                  flush=True)
            raise ValueError("Synthetic HTTP command was rejected")
        return response.json()

    def report(self):
        proposal = self.post("/api/report-proposals", {"message":
            "Synthetic London 2026-09-20 to 2026-10-08 for a synthetic evaluation workshop"})
        return self.post("/api/reports", {"proposalToken": proposal["proposalToken"],
                         "header": proposal["header"], "confirmed": True})["id"]

    def budget(self):
        with Session(self.engine) as db:
            item = db.scalar(select(ModelBudget).where(ModelBudget.key == "global"))
            return {"calls": item.calls if item else 0,
                    "reservedUsd": item.reserved_usd if item else "0"}

    def owns_next_job(self, model, expected_id=None):
        with Session(self.engine) as db:
            now = datetime.now(UTC)
            queued = model.state == "queued"
            if model is ExpenseJob:
                queued = and_(queued, model.available_at <= now)
            query = select(model).where(or_(queued, and_(
                model.state == "processing", model.lease_until <= now)))
            if model is ExpenseJob:
                query = query.order_by(model.available_at, model.id)
            else:
                query = query.order_by(model.created_at)
            item = db.scalar(query.limit(1))
            target = item.expense_id if item is not None and model is ExpenseJob else (
                item.id if item is not None else None)
            if item is None or item.session_id != self.owner or (
                expected_id is not None and str(target) != str(expected_id)
            ):
                raise ValueError("Refusing to process an unrelated queued provider job")

    def receipt(self, case):
        report = self.report()
        content = render_sources(case["documents"])
        started = monotonic()
        uploaded = self.client.post(f"/api/reports/{report}/evidence", headers=self.headers,
                                    data={"source": "workspace"},
                                    files={"files": (case["id"] + ".png", content, "image/png")})
        if uploaded.status_code != 201:
            raise ValueError("Synthetic evidence upload was rejected")
        document = uploaded.json()["documents"][0]["id"]
        for _ in range(20):
            rows = self.client.get(f"/api/reports/{report}/evidence").json()["documents"]
            if next(row for row in rows if row["id"] == document)["state"] == "validated":
                break
            if not run_once(self.engine):
                raise ValueError("Synthetic evidence validation stopped")
        expense = self.post(f"/api/reports/{report}/expenses", {"documentId": document})["expense"]
        self.owns_next_job(ExpenseJob, expense["id"])
        run_expense_once(self.engine, self.limits, AgentsExtractor(self.limits),
                         self.policy, HistoricalFx.from_env(os.environ))
        saved = self.client.get(f"/api/expenses/{expense['id']}").json()
        suggestion = saved["suggestion"]
        return {"caseId": case["id"], "state": saved["state"],
                "failureCode": saved["failureCode"], "expenseId": expense["id"],
                "reportId": report,
                "inputSha256": hashlib.sha256(content).hexdigest(),
                "output": normalize_documents(suggestion["output"],
                    {document: case["documents"][0]["documentId"]}) if suggestion else None,
                "diagnostics": suggestion["diagnostics"] if suggestion else None,
                "calculation": saved["calculation"],
                "uploadToResultMs": int((monotonic() - started) * 1000),
                "note": "Synthetic transcript rendering; not real-photo robustness proof"}

    def question(self, report, case, mode):
        item = self.post(f"/api/reports/{report}/policy-questions", {
            "requestId": str(uuid4()), "question": case["question"], "mode": mode})
        self.owns_next_job(PolicyQuestion, item["id"])
        run_question_once(self.engine, self.limits)
        questions = self.client.get(f"/api/reports/{report}/policy-questions").json()["questions"]
        saved = next(question for question in questions if question["id"] == item["id"])
        result = saved["result"]
        return {"caseId": case["id"], "mode": mode,
                "policyVersion": saved["policyVersion"], "state": saved["state"],
                "failureCode": saved["failureCode"],
                "result": {key: result[key] for key in ["state", "answer", "citations"]}
                    if result else None,
                "diagnostics": result.get("diagnostics") if result else None,
                "humanReview": {}, "humanReviewRequired": True}

    def close(self):
        self.client.__exit__(None, None, None)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--authorize-paid", action="store_true")
    parser.add_argument("--release-heldout", action="store_true")
    parser.add_argument("--suite", choices=["meal", "policy"], required=True)
    parser.add_argument("--split", choices=["development", "heldout"], default="development")
    parser.add_argument("--limit", type=int)
    parser.add_argument("--mode", action="append", choices=["rag", "fullContext"])
    parser.add_argument(
        "--case", action="append", default=[], help="Select explicit synthetic case IDs"
    )
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if not args.authorize_paid or args.split == "heldout" and not args.release_heldout:
        parser.error("Explicit paid and held-out release authorization is required")
    if args.limit is not None and args.limit < 1:
        parser.error("Limit must be positive")
    if not args.output.resolve().is_relative_to(ROOT / "artifacts/local"):
        parser.error("Live result packets must remain in ignored artifacts/local")
    source = ROOT / "fixtures" / ("meals" if args.suite == "meal" else "policy")
    # Only id, documents or question enter the runner; labels stay in the scorer.
    cases = json.loads((source / args.split / "cases.json").read_text())["cases"]
    cases = [{key: case[key] for key in ["id", "documents" if args.suite == "meal" else "question"]}
             for case in cases]
    if args.case:
        if set(args.case) - {case["id"] for case in cases}:
            parser.error("Unknown synthetic case selection")
        cases = [case for case in cases if case["id"] in args.case]
    if args.limit:
        cases = cases[:args.limit]
    packet = json.loads(args.output.read_text()) if args.output.exists() else {
        "suite": args.suite, "split": args.split, "synthetic": True,
        "model": MODEL, "reasoning": REASONING_EFFORT, "promptVersion": PROMPT_VERSION,
        "policyVersion": None, "records": []}
    if any(packet.get(key) != value for key, value in {
        "suite": args.suite, "split": args.split, "model": MODEL,
        "reasoning": REASONING_EFFORT, "promptVersion": PROMPT_VERSION
    }.items()):
        raise ValueError("Resume packet does not match the requested suite or model configuration")
    os.environ["ARIZE_ENABLED"] = "true"
    run = Run()
    try:
        if packet["policyVersion"] not in {None, run.policy.version}:
            raise ValueError("Resume packet does not match the active policy")
        packet["policyVersion"] = run.policy.version
        complete = {(row["caseId"], row.get("mode")) for row in packet["records"]}
        report = run.report() if args.suite == "policy" else None
        for case in cases:
            for mode in (args.mode or ["rag", "fullContext"]) if args.suite == "policy" else [None]:
                if (case["id"], mode) in complete:
                    continue
                record = run.question(report, case, mode) if mode else run.receipt(case)
                packet["records"].append(record)
                packet["budget"] = run.budget()
                save(args.output, packet)
                print(json.dumps({"caseId": case["id"], "mode": mode,
                                  "state": record["state"], "failureCode": record["failureCode"],
                                  "budget": packet["budget"]}), flush=True)
                if record["failureCode"] == "budget_exhausted":
                    return
    finally:
        run.close()


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(json.dumps({"status": "stopped", "error_type": type(error).__name__}))
        raise SystemExit(1) from None

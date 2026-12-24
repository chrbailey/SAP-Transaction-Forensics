import json

import pytest

from src.report.evidence_ledger import EvidenceLedger, create_evidence_ledger


def test_populated_ledger_round_trip_with_and_without_coverage():
    documents = [{"doc_key": "record-1", "consolidated_text": "Order"}]
    ledger = create_evidence_ledger(documents, documents, {}, {})
    serialized = json.dumps(ledger.to_dict())
    payload = json.loads(serialized)

    assert EvidenceLedger.from_dict(payload).to_dict() == ledger.to_dict()
    assert payload == json.loads(serialized)

    payload["reproducibility"]["package_version"] = "3.0.1"
    for usage in payload["field_usage"]:
        del usage["coverage"]
    restored = EvidenceLedger.from_dict(payload)
    assert restored.reproducibility.package_version == "3.0.1"
    assert restored.field_usage == ledger.field_usage

    payload["field_usage"][0]["unexpected"] = True
    with pytest.raises(TypeError, match="unexpected"):
        EvidenceLedger.from_dict(payload)

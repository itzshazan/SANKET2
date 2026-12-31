"""Module 2: landslide scars found in satellite images, and the officers' decision on each one.

The model marks possible scars; a district officer confirms or rejects them. Only confirmed scars are
shown with a district's landslide records. They never change a hazard level, an alert or the confidence model.
"""

from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from module2 import service as scars

from . import auth, records
from .auth import User, current_user

router = APIRouter(prefix="/api/v1/module1", tags=["Module 2: Satellite scars"])


class ScarDecision(BaseModel):
    scar_id: str = Field(..., min_length=1, max_length=120)
    decision: Optional[Literal["confirmed", "rejected"]] = Field(None, description="null removes the decision")


def decisions() -> Dict[str, Dict[str, Any]]:
    with records._lock, records._conn() as con:
        rows = con.execute("SELECT scar_id, decision, decided_by, decided_at FROM scar_decisions").fetchall()
    return {r["scar_id"]: {"decision": r["decision"], "decided_by": r["decided_by"], "decided_at": r["decided_at"]} for r in rows}


def summary() -> Dict[str, Any]:
    places, made = scars.results()["places"], decisions()
    known = scars.scar_ids()
    return {"places": len(places), "marked": len(known),
            "confirmed": sum(d["decision"] == "confirmed" for i, d in made.items() if i in known)}


def add_to_district(detail: Dict[str, Any]) -> Dict[str, Any]:
    """Confirmed scars near each hotspot, next to (not inside) the landslide catalogue counts."""
    made = decisions()
    for h in detail.get("hotspots", []):
        h["satellite_scars"] = scars.confirmed_near(h["lat"], h["lon"], made)
    return detail


@router.get("/scars", dependencies=[Depends(current_user)])
def list_scars():
    made, res = decisions(), scars.results()
    return {
        "model": scars.model_info(), "images": res["images"], "generated_at": res["generated_at"],
        "places": [{**p, "scars": [{**s, **made.get(s["id"], {"decision": None})} for s in p["scars"]]} for p in res["places"]],
    }


@router.put("/scars/decision")
def decide(body: ScarDecision, user: User = Depends(records.officer)):
    if body.scar_id not in scars.scar_ids():
        raise HTTPException(status_code=404, detail="Unknown scar")
    with records._lock, records._conn() as con:
        if body.decision is None:
            con.execute("DELETE FROM scar_decisions WHERE scar_id=?", (body.scar_id,))
        else:
            con.execute("INSERT INTO scar_decisions (scar_id, decision, decided_by, decided_at) VALUES (?,?,?,?) "
                        "ON CONFLICT(scar_id) DO UPDATE SET decision=excluded.decision, decided_by=excluded.decided_by, "
                        "decided_at=excluded.decided_at", (body.scar_id, body.decision, user.email, records._now()))
    auth.audit(user, f"scar_{body.decision or 'reset'}", body.scar_id)
    return {"scar_id": body.scar_id, **decisions().get(body.scar_id, {"decision": None})}

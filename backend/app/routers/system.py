import logging
from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from .. import __version__
from ..database import database_kind, get_db
from ..models import Product
from ..schemas import HealthResponse, StatsResponse

router = APIRouter(tags=["system"])
log = logging.getLogger(__name__)


@router.get("/", include_in_schema=False)
def root():
    return {
        "name": "Inventory API",
        "version": __version__,
        "status": "running",
        "endpoints": {
            "products": "/api/products",
            "stats": "/api/stats",
            "health": "/api/health",
            "docs": "/docs",
        },
    }


@router.get("/api/health", response_model=HealthResponse)
def health(db: Session = Depends(get_db)):
    now = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        log.exception("health check: database unreachable")
        body = HealthResponse(status="unhealthy", database="unavailable", version=__version__, timestamp=now)
        return JSONResponse(status_code=503, content=body.model_dump())
    return HealthResponse(status="healthy", database="connected", version=__version__, timestamp=now)


@router.get("/api/stats", response_model=StatsResponse)
def stats(db: Session = Depends(get_db)):
    total_products, total_quantity, total_value = db.execute(
        select(
            func.count(Product.id),
            func.coalesce(func.sum(Product.quantity), 0),
            func.coalesce(func.sum(Product.price * Product.quantity), 0),
        )
    ).one()
    return StatsResponse(
        total_products=int(total_products),
        total_quantity=int(total_quantity),
        total_inventory_value=round(float(total_value), 2),
        database_type=database_kind(db.get_bind()),
    )

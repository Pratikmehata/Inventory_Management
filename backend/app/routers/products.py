from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..database import get_db
from ..models import Product
from ..schemas import MessageResponse, ProductCreate, ProductResponse, ProductUpdate
from ..security import require_write_access

router = APIRouter(prefix="/api/products", tags=["products"])


def _get_or_404(db: Session, product_id: int) -> Product:
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Product not found")
    return product


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


# Plain `def` handlers: FastAPI runs them in a threadpool, so the synchronous
# DB driver does not block the event loop.
@router.get("", response_model=list[ProductResponse])
def list_products(
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    q: str | None = Query(None, max_length=100, description="Case-insensitive name search"),
    category: str | None = Query(None, max_length=50),
    skip: int = Query(0, ge=0, le=10_000_000),
    limit: int | None = Query(None, ge=1),
):
    limit = min(limit or settings.default_page_size, settings.max_page_size)
    stmt = select(Product)
    count_stmt = select(func.count(Product.id))
    if q and q.strip():
        pattern = f"%{_escape_like(q.strip())}%"
        cond = Product.name.ilike(pattern, escape="\\")
        stmt, count_stmt = stmt.where(cond), count_stmt.where(cond)
    if category:
        stmt, count_stmt = stmt.where(Product.category == category), count_stmt.where(
            Product.category == category
        )
    response.headers["X-Total-Count"] = str(db.scalar(count_stmt) or 0)
    stmt = stmt.order_by(Product.created_at.desc(), Product.id.desc()).offset(skip).limit(limit)
    return db.scalars(stmt).all()


@router.post(
    "",
    response_model=ProductResponse,
    status_code=201,
    dependencies=[Depends(require_write_access)],
)
def create_product(payload: ProductCreate, db: Session = Depends(get_db)):
    product = Product(**payload.model_dump())
    db.add(product)
    db.commit()
    db.refresh(product)
    return product


@router.get("/{product_id}", response_model=ProductResponse)
def get_product(product_id: int, db: Session = Depends(get_db)):
    return _get_or_404(db, product_id)


@router.put(
    "/{product_id}",
    response_model=ProductResponse,
    dependencies=[Depends(require_write_access)],
)
def update_product(product_id: int, payload: ProductUpdate, db: Session = Depends(get_db)):
    product = _get_or_404(db, product_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(product, field, value)
    db.commit()
    db.refresh(product)
    return product


@router.delete(
    "/{product_id}",
    response_model=MessageResponse,
    dependencies=[Depends(require_write_access)],
)
def delete_product(product_id: int, db: Session = Depends(get_db)):
    product = _get_or_404(db, product_id)
    db.delete(product)
    db.commit()
    return MessageResponse(message="Product deleted successfully")

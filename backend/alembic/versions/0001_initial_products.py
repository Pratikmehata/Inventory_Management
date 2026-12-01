"""Baseline: products table as created by v1 (create_all).

Idempotent: production already has this table from v1, so it is only
created when missing.

Revision ID: 0001
Revises:
"""
import sqlalchemy as sa

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    if sa.inspect(op.get_bind()).has_table("products"):
        return
    op.create_table(
        "products",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("category", sa.String(50)),
        sa.Column("quantity", sa.Integer()),
        sa.Column("price", sa.Float()),
        sa.Column("created_at", sa.DateTime()),
    )
    op.create_index("ix_products_id", "products", ["id"])


def downgrade() -> None:
    op.drop_table("products")

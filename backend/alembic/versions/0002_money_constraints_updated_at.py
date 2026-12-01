"""NUMERIC(12,2) prices, NOT NULL + CHECK constraints, updated_at, lookup indexes.

Existing rows are repaired first (NULLs -> defaults, negatives -> 0) so the new
constraints cannot fail on legacy data.

Revision ID: 0002
Revises: 0001
"""
import sqlalchemy as sa

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    bind.execute(sa.text("UPDATE products SET category = 'General' WHERE category IS NULL OR category = ''"))
    bind.execute(sa.text("UPDATE products SET quantity = 0 WHERE quantity IS NULL OR quantity < 0"))
    bind.execute(sa.text("UPDATE products SET price = 0 WHERE price IS NULL OR price < 0"))
    bind.execute(sa.text("UPDATE products SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL"))

    with op.batch_alter_table("products") as batch:
        batch.add_column(sa.Column("updated_at", sa.DateTime(), nullable=True))
    bind.execute(sa.text("UPDATE products SET updated_at = created_at"))

    with op.batch_alter_table("products") as batch:
        batch.alter_column("category", existing_type=sa.String(50), nullable=False)
        batch.alter_column("quantity", existing_type=sa.Integer(), nullable=False)
        batch.alter_column(
            "price",
            existing_type=sa.Float(),
            type_=sa.Numeric(12, 2),
            nullable=False,
            postgresql_using="round(price::numeric, 2)",
        )
        batch.alter_column("created_at", existing_type=sa.DateTime(), nullable=False)
        batch.alter_column("updated_at", existing_type=sa.DateTime(), nullable=False)
        batch.create_check_constraint("ck_products_quantity_nonneg", "quantity >= 0")
        batch.create_check_constraint("ck_products_price_nonneg", "price >= 0")
    op.create_index("ix_products_name", "products", ["name"])
    op.create_index("ix_products_category", "products", ["category"])


def downgrade() -> None:
    op.drop_index("ix_products_category", table_name="products")
    op.drop_index("ix_products_name", table_name="products")
    with op.batch_alter_table("products") as batch:
        batch.drop_constraint("ck_products_price_nonneg", type_="check")
        batch.drop_constraint("ck_products_quantity_nonneg", type_="check")
        batch.alter_column("price", existing_type=sa.Numeric(12, 2), type_=sa.Float(), nullable=True)
        batch.drop_column("updated_at")

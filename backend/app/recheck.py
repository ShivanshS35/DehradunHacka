from .db import SessionLocal, create_tables
from .service import recheck_saved

if __name__ == "__main__":
    create_tables()
    with SessionLocal() as db:
        print(recheck_saved(db))
